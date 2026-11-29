import { sql } from "drizzle-orm";
import type { SyncPhotosResponse } from "@librephotos/api-client";
import { createTestDb, insertLocalAlbum, insertLocalAsset, type TestDb } from "@librephotos/local-db/testing";
import {
  enqueueBackups,
  localDataAccount,
  logoutPending,
  markDone,
  markLogoutPending,
  setBackupConfig,
  setMetaNumber,
  META_FAVORITE_MIN_RATING,
} from "@librephotos/local-db";
import { favoritePhotos } from "@/mutations/actions";
import { runHashPass } from "../device/hasher";
import { FakeHasher } from "../device/__tests__/fake-media";
import type { SyncPullParams } from "../remote/source";
import { cancelSync, isSyncing, needsInitialSeed, repairSync, syncAll } from "../orchestrator";
import {
  accountKey,
  activeAccount,
  enterAccount,
  enterStoredAccount,
  leaveAccount,
  endedByServer,
  type Account,
  type PendingFlag,
} from "../account";
import { FakeSource, emptyStore, photoItem } from "./fake-source";

const A: Account = { serverUrl: "https://a.example", userId: 1 };
const B: Account = { serverUrl: "https://b.example", userId: 2 };
const sameUserOtherServer: Account = { serverUrl: "https://b.example", userId: 1 };

class HeldPhotos extends FakeSource {
  private release: () => void = () => undefined;
  readonly fetched: Promise<void>;
  private markFetched: () => void = () => undefined;

  constructor(...args: ConstructorParameters<typeof FakeSource>) {
    super(...args);
    this.fetched = new Promise((resolve) => (this.markFetched = resolve));
  }

  override async photos(p: SyncPullParams): Promise<SyncPhotosResponse> {
    this.markFetched();
    await new Promise<void>((resolve) => (this.release = resolve));
    return await super.photos(p);
  }

  answer(): void {
    this.release();
  }
}

async function count(t: TestDb, table: string): Promise<number> {
  const row = await t.db.get<{ n: number }>(sql.raw(`SELECT COUNT(*) AS n FROM ${table}`));
  return row.n;
}

class KeychainFlag implements PendingFlag {
  value = false;
  refuse = false;
  refuseClear = false;
  set = async (): Promise<void> => {
    if (this.refuse) throw new Error("keychain locked");
    this.value = true;
  };
  clear = async (): Promise<void> => {
    if (this.refuseClear) throw new Error("keychain locked");
    this.value = false;
  };
  isPending = async (): Promise<boolean> => this.value;
}

async function refuseLogoutMarker(t: TestDb): Promise<void> {
  await t.db.run(
    sql.raw(
      "CREATE TRIGGER refuse_logout_marker BEFORE INSERT ON app_meta WHEN NEW.key = 'logout_pending' BEGIN SELECT RAISE(ABORT, 'disk full'); END"
    )
  );
}

function storeOf(...ids: string[]) {
  const store = emptyStore();
  store.photo = ids.map((id, i) => photoItem(id, { image_hash: `hash-${id}`, last_modified: 1000 + i }));
  return store;
}

describe("account change on one phone", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await setMetaNumber(t.db, META_FAVORITE_MIN_RATING, 4);
  });
  afterEach(async () => {
    await endedByServer(t.db);
    t.close();
  });

  it("never applies a page fetched before the drain was cancelled", async () => {
    const source = new HeldPhotos(storeOf("a1"));
    const drain = syncAll(t.db, source, { skipIntegrity: true }).catch(() => undefined);
    await source.fetched;

    cancelSync();
    source.answer();
    await drain;

    expect(await count(t, "remote_photo")).toBe(0);
  });

  it("logout waits for the drain, then wipes the mirror, outbox and upload queue", async () => {
    await enterAccount(t.db, A);
    const source = new HeldPhotos(storeOf("a1"));
    const drain = syncAll(t.db, source, { skipIntegrity: true }).catch(() => undefined);
    await source.fetched;
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });

    const logout = leaveAccount(t.db);
    expect(activeAccount()).toBeNull();
    source.answer();
    await logout;
    await drain;

    expect(isSyncing()).toBe(false);
    for (const table of ["remote_photo", "outbox", "upload_queue", "sync_state", "job_queue"]) {
      expect(await count(t, table)).toBe(0);
    }
    expect(await localDataAccount(t.db)).toBeNull();
  });

  it("holds the next login until the wipe is done", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    const seen: number[] = [];

    const logout = leaveAccount(t.db);
    const login = enterAccount(t.db, B, {
      beforeActive: async () => {
        seen.push(await count(t, "outbox"));
      },
    });
    await Promise.all([logout, login]);

    expect(seen).toEqual([0]);
    expect(activeAccount()).toEqual(B);
    expect(await localDataAccount(t.db)).toBe(accountKey(B));
  });

  it("resets for another user or another server after a session that only expired, and seeds from zero", async () => {
    await enterAccount(t.db, A);
    await syncAll(t.db, new FakeSource(storeOf("a1", "a2")), { skipIntegrity: true });
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    await endedByServer(t.db);

    await enterAccount(t.db, sameUserOtherServer);

    expect(await count(t, "remote_photo")).toBe(0);
    expect(await count(t, "outbox")).toBe(0);
    expect(await needsInitialSeed(t.db)).toBe(true);

    await endedByServer(t.db);
    await enterAccount(t.db, B);
    await syncAll(t.db, new FakeSource(storeOf("b-old")), { skipIntegrity: true });
    const ids = await t.db.all<{ id: string }>(sql`SELECT id FROM remote_photo ORDER BY id`);
    expect(ids.map((r) => r.id)).toEqual(["b-old"]);
  });

  it("keeps the data of the same account when its session comes back", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    await endedByServer(t.db);

    await enterStoredAccount(t.db, async () => ({ ...A }));

    expect(await count(t, "outbox")).toBe(1);
    expect(activeAccount()).toEqual(A);
  });

  it("stays signed out when nothing is stored", async () => {
    await enterStoredAccount(t.db, async () => null);
    expect(activeAccount()).toBeNull();
  });

  it("backs the device up to the new account after the switch", async () => {
    await enterAccount(t.db, A);
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAsset(t.db, { id: "dev1" });
    await insertLocalAlbum(t.db, { id: "__library__", backupSelection: 1, assetIds: ["dev1"] });
    const hasher = new FakeHasher();
    hasher.map.set("dev1", "m1");
    await runHashPass(t.db, hasher, { userId: A.userId, now: 1, yield: async () => undefined });
    expect(await enqueueBackups(t.db, 1)).toBe(1);
    await markDone(t.db, "dev1", "pA");

    await leaveAccount(t.db);
    await enterAccount(t.db, B);
    await setBackupConfig(t.db, { enabled: true });
    await insertLocalAsset(t.db, { id: "dev1" });
    await insertLocalAlbum(t.db, { id: "__library__", backupSelection: 1, assetIds: ["dev1"] });
    const hashed = await runHashPass(t.db, hasher, { userId: B.userId, now: 2, yield: async () => undefined });

    expect(hashed.hashed).toBe(1);
    expect(await enqueueBackups(t.db, 2)).toBe(1);
    const row = await t.db.get<{ hash: string }>(sql`SELECT hash FROM local_asset WHERE id = 'dev1'`);
    expect(row.hash).toBe(`m1${B.userId}`);
  });

  it("forgets the thumbnail files with the rows", async () => {
    const forgotten: string[] = [];
    await enterAccount(t.db, A, { forgetFiles: async () => void forgotten.push("enter A") });
    await enterAccount(t.db, A, { forgetFiles: async () => void forgotten.push("enter A again") });
    await leaveAccount(t.db, { forgetFiles: async () => void forgotten.push("leave") });

    expect(forgotten).toEqual(["enter A", "leave"]);
  });

  it("logs out on the phone when the server cannot be told", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    const steps: string[] = [];

    const result = await leaveAccount(t.db, {
      tellServer: async () => {
        steps.push(`tell, pending=${String(await logoutPending(t.db))}`);
        return false;
      },
      clearTokens: async () => void steps.push("clear tokens"),
      forgetFiles: async () => void steps.push("forget files"),
    });

    expect(result).toEqual({ told: false, finished: "done" });
    expect(steps).toEqual(["clear tokens", "tell, pending=true", "forget files"]);
    expect(await count(t, "outbox")).toBe(0);
    expect(await logoutPending(t.db)).toBe(false);
  });

  it("finishes a logout that was killed before the wipe on the next start", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    await markLogoutPending(t.db);
    const steps: string[] = [];

    const resumed = await enterStoredAccount(t.db, async () => ({ ...A }), {
      clearTokens: async () => void steps.push("clear tokens"),
      forgetFiles: async () => void steps.push("forget files"),
    });

    expect(resumed).toBe("loggedOut");
    expect(steps).toEqual(["clear tokens", "forget files"]);
    expect(await count(t, "outbox")).toBe(0);
    expect(activeAccount()).toBeNull();
  });

  it("finishes a pending logout when the server refuses the blacklisted token, and keeps the data otherwise", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });

    expect(await endedByServer(t.db)).toBe("signedOut");
    expect(await count(t, "outbox")).toBe(1);

    await markLogoutPending(t.db);
    expect(await endedByServer(t.db)).toBe("loggedOut");
    expect(await count(t, "outbox")).toBe(0);
  });

  it("wipes on a sign-in while a logout is still pending, even for the same account", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    await endedByServer(t.db);
    await markLogoutPending(t.db);

    await enterAccount(t.db, A);

    expect(await count(t, "outbox")).toBe(0);
    expect(await logoutPending(t.db)).toBe(false);
    expect(await localDataAccount(t.db)).toBe(accountKey(A));
  });

  it("does not activate an account whose sign-in was overtaken by a logout", async () => {
    const stored: string[] = [];
    const login = enterAccount(t.db, A, { beforeActive: async () => void stored.push("tokens") });
    const logout = leaveAccount(t.db);

    expect(await login).toBe(false);
    await logout;
    expect(stored).toEqual([]);
    expect(activeAccount()).toBeNull();
  });

  it("registers a repair at once, so a logout waits for it and nothing runs after the wipe", async () => {
    await enterAccount(t.db, A);
    const source = new HeldPhotos(storeOf("a1"));
    const repair = repairSync(t.db, source, { skipIntegrity: true }).catch(() => undefined);
    expect(isSyncing()).toBe(true);

    const logout = leaveAccount(t.db);
    await Promise.race([source.fetched, repair]);
    source.answer();
    await logout;
    await repair;

    expect(isSyncing()).toBe(false);
    expect(await count(t, "remote_photo")).toBe(0);
    expect(await count(t, "job_queue")).toBe(0);
  });

  it("still signs out and wipes when clearing the tokens or the files fails, and retries them on the next start", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    const failing = new Error("keychain locked");

    const result = await leaveAccount(t.db, {
      clearTokens: async () => Promise.reject(failing),
      forgetFiles: async () => Promise.reject(failing),
    });

    expect(result).toEqual({ told: true, finished: "retrying" });
    expect(await count(t, "outbox")).toBe(0);
    expect(await logoutPending(t.db)).toBe(true);

    const retried: string[] = [];
    const resumed = await enterStoredAccount(t.db, async () => ({ ...A }), {
      clearTokens: async () => void retried.push("clear tokens"),
      forgetFiles: async () => void retried.push("forget files"),
    });
    expect(resumed).toBe("loggedOut");
    expect(retried).toEqual(["clear tokens", "forget files"]);
    expect(await logoutPending(t.db)).toBe(false);
  });

  it("keeps the logout pending when the wipe itself fails, and finishes it on the next start", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    const batch = jest.spyOn(t.db, "batch").mockRejectedValueOnce(new Error("disk full"));

    const result = await leaveAccount(t.db);
    batch.mockRestore();

    expect(result.finished).toBe("retrying");
    expect(activeAccount()).toBeNull();
    expect(await logoutPending(t.db)).toBe(true);
    expect(await count(t, "outbox")).toBe(1);

    expect(await enterStoredAccount(t.db, async () => ({ ...A }))).toBe("loggedOut");
    expect(await count(t, "outbox")).toBe(0);
  });

  it("keeps the logout in the keychain while the server is told when the database marker cannot be written", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    await refuseLogoutMarker(t);
    const flag = new KeychainFlag();
    let pendingWhileTelling = false;

    const result = await leaveAccount(t.db, {
      pendingFlag: flag,
      tellServer: async () => {
        pendingWhileTelling = (await logoutPending(t.db)) || (await flag.isPending());
        return true;
      },
    });

    expect(pendingWhileTelling).toBe(true);
    expect(result).toEqual({ told: true, finished: "done" });
    expect(flag.value).toBe(false);
  });

  it("finishes a logout on the next start when only the keychain marker survived the kill", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    const flag = new KeychainFlag();
    flag.value = true;
    const steps: string[] = [];

    const resumed = await enterStoredAccount(t.db, async () => ({ ...A }), {
      pendingFlag: flag,
      clearTokens: async () => void steps.push("clear tokens"),
    });

    expect(resumed).toBe("loggedOut");
    expect(steps).toEqual(["clear tokens"]);
    expect(await count(t, "outbox")).toBe(0);
    expect(flag.value).toBe(false);
    expect(activeAccount()).toBeNull();
  });

  it("clears the tokens and wipes before it tells the server when no marker can be written", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    await refuseLogoutMarker(t);
    const flag = new KeychainFlag();
    flag.refuse = true;
    const steps: string[] = [];

    const result = await leaveAccount(t.db, {
      pendingFlag: flag,
      clearTokens: async () => void steps.push("clear tokens"),
      forgetFiles: async () => void steps.push("forget files"),
      tellServer: async () => {
        steps.push(`tell, outbox=${await count(t, "outbox")}`);
        return true;
      },
    });

    expect(steps).toEqual(["clear tokens", "forget files", "tell, outbox=0"]);
    expect(result).toEqual({ told: true, finished: "done" });
  });

  it("reports a logout it cannot retry when the markers and the wipe all fail", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    await refuseLogoutMarker(t);
    const flag = new KeychainFlag();
    flag.refuse = true;
    const batch = jest.spyOn(t.db, "batch").mockRejectedValueOnce(new Error("disk full"));

    const result = await leaveAccount(t.db, { pendingFlag: flag });
    batch.mockRestore();

    expect(result.finished).toBe("stranded");
    expect(await logoutPending(t.db)).toBe(false);
    expect(await count(t, "outbox")).toBe(1);
  });

  it("clears the keychain marker with the wipe of the next sign-in", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    await endedByServer(t.db);
    const flag = new KeychainFlag();
    flag.value = true;

    expect(await enterAccount(t.db, A, { pendingFlag: flag })).toBe(true);

    expect(await count(t, "outbox")).toBe(0);
    expect(flag.value).toBe(false);
  });

  it("ends the session before it writes the database marker, which may wait behind the drain", async () => {
    await enterAccount(t.db, A);
    const steps: string[] = [];
    const flag = new KeychainFlag();
    flag.set = async () => {
      steps.push("keychain marker");
      flag.value = true;
    };

    await leaveAccount(t.db, {
      pendingFlag: flag,
      clearTokens: async () => {
        steps.push(`clear tokens, database marker=${String(await logoutPending(t.db))}`);
      },
    });

    expect(steps).toEqual(["keychain marker", "clear tokens, database marker=false"]);
  });

  it("keeps the logout pending when the tokens are still there after clearTokens", async () => {
    await enterAccount(t.db, A);
    const flag = new KeychainFlag();

    const result = await leaveAccount(t.db, {
      pendingFlag: flag,
      clearTokens: async () => undefined,
      tokensGone: async () => false,
    });

    expect(result.finished).toBe("retrying");
    expect(flag.value).toBe(true);
    expect(await logoutPending(t.db)).toBe(true);
  });

  it("reports a logout whose keychain marker could not be deleted as unfinished, and retries it", async () => {
    await enterAccount(t.db, A);
    const flag = new KeychainFlag();
    flag.refuseClear = true;

    expect((await leaveAccount(t.db, { pendingFlag: flag })).finished).toBe("retrying");
    expect(flag.value).toBe(true);

    flag.refuseClear = false;
    expect(await enterStoredAccount(t.db, async () => null, { pendingFlag: flag })).toBe("loggedOut");
    expect(flag.value).toBe(false);
  });

  it("tells the server when a start finishes a logout, and says so when it could not", async () => {
    await enterAccount(t.db, A);
    await favoritePhotos(t.db, { imageHashes: ["hash-a1"], favorite: true });
    await markLogoutPending(t.db);
    const told: string[] = [];

    const resumed = await enterStoredAccount(t.db, async () => ({ ...A }), {
      tellServer: async () => {
        told.push(`tell, outbox=${await count(t, "outbox")}`);
        return false;
      },
    });

    expect(resumed).toBe("loggedOutNotTold");
    expect(told).toEqual(["tell, outbox=1"]);
    expect(await count(t, "outbox")).toBe(0);
  });

  it("still signs in when the keychain marker cannot be deleted after the wipe", async () => {
    await enterAccount(t.db, A);
    await endedByServer(t.db);
    const flag = new KeychainFlag();
    flag.value = true;
    flag.refuseClear = true;

    expect(await enterAccount(t.db, A, { pendingFlag: flag })).toBe(true);
    expect(activeAccount()).toEqual(A);
  });
});
