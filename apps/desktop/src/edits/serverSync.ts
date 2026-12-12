import {
  ApiError,
  createApiClient,
  endpoints,
  forUser,
  judgeFailure,
  serverAnswers,
  type ApiClient,
  type Failure,
} from "@librephotos/api-client/core";
import {
  claimOutboxEntry,
  completeOutboxEntry,
  countOutboxWithError,
  countStuckOutbox,
  deleteMetaWithoutAsset,
  discardStuckOutbox,
  enqueueOutboxEntry,
  getMeta,
  getMetaEntry,
  localFlagStates,
  META_FAVORITE_MIN_RATING,
  outboxCounts,
  outboxEntries,
  outboxPayload,
  refreshFavorites,
  rejectOutboxEntry,
  requeueOutboxEntry,
  resetInflightOutbox,
  retryOutboxEntry,
  retryStuckOutbox,
  rewriteOutboxEntry,
  setMeta,
  type OutboxCounts,
} from "@librephotos/local-db";
import { z } from "zod";
import { db } from "../db/database";
import { createLiveStore } from "../db/live";
import { t } from "../i18n";
import { inTauri } from "../ipc";
import { ContractError, errorMessage, NotSignedIn, serverCall } from "../server/errors";
import { accessToken, client, loadSession, onSessionChange, serverUrl, sessionTokens, signedInUser } from "../server/session";
import { nativeFetch } from "../server/transport";

export const EDIT_KIND = "desktop_photo_edit";
const RETRY_EVERY_MS = 30_000;
export const LEGACY_EDIT_MARKER = "queued before the update for another account, so the app cannot tell which server it is for";
const ADOPTED_KEY = "desktop_edit_outbox_adopted";
export const EARLIER_MD5S = "server_md5s:";
const FOLDER_ACCOUNT_KEY = "folder_account";

const Md5 = z.string().regex(/^[0-9a-f]{32}$/);
const KeywordChange = z.object({ add: z.array(z.string()), remove: z.array(z.string()) });
const Position = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const EditPayload = z.object({
  server: z.string().min(1),
  md5s: z.array(Md5).min(1),
  userId: z.number().int(),
  field: z.enum(["rating", "caption", "keywords", "takenAt", "location", "hidden", "archived"]),
  value: z.union([z.number(), z.string(), z.boolean(), KeywordChange, Position, z.null()]),
});
const LegacyEditPayload = z.object({
  md5: Md5,
  userId: z.number().int(),
  field: z.enum(["rating", "caption", "keywords", "takenAt"]),
  value: z.union([z.number(), z.string(), z.array(z.string())]),
});
export type EditPayload = z.infer<typeof EditPayload>;
export type ServerEdit = {
  rating?: number;
  caption?: string;
  keywords?: string[];
  takenAt?: string;
  location?: z.infer<typeof Position> | null;
  hidden?: boolean;
  archived?: boolean;
};
export type EditTarget = { server: string; userId: number; md5s: string[] };

const norm = (k: string) => k.trim().toLowerCase();

export function keywordChange(before: readonly string[] | null, after: readonly string[]): z.infer<typeof KeywordChange> {
  const wanted = new Set(after.map(norm));
  const had = new Set((before ?? []).map(norm));
  return {
    add: after.map(k => k.trim()).filter(k => k !== "" && !had.has(norm(k))),
    remove: (before ?? []).map(k => k.trim()).filter(k => k !== "" && !wanted.has(norm(k))),
  };
}

function fieldValue(edit: ServerEdit, field: EditField, keywordsBefore: readonly string[] | null): FieldValue | undefined {
  if (field === "keywords") {
    if (edit.keywords === undefined) return undefined;
    const change = keywordChange(keywordsBefore, edit.keywords);
    return change.add.length === 0 && change.remove.length === 0 ? undefined : change;
  }
  if (field === "location") return edit.location === undefined ? undefined : edit.location && { lat: edit.location.lat, lon: edit.location.lon };
  if (field === "takenAt") return edit.takenAt === "" ? undefined : edit.takenAt;
  return edit[field];
}

export async function queueServerEdit(target: EditTarget, edit: ServerEdit, keywordsBefore: readonly string[] | null = null): Promise<number> {
  const first = target.md5s[0];
  if (first === undefined) return 0;
  let queued = 0;
  for (const field of ["rating", "caption", "keywords", "takenAt", "location", "hidden", "archived"] as const) {
    const value = fieldValue(edit, field, keywordsBefore);
    if (value === undefined) continue;
    const payload = EditPayload.parse({ ...target, field, value });
    const key = `${target.server}|${first}${target.userId}:${field}`;
    await enqueueOutboxEntry(db, EDIT_KIND, payload, { key: field === "keywords" ? `${key}:${crypto.randomUUID()}` : key });
    queued++;
  }
  if (queued > 0) wakeEditSync();
  return queued;
}

const MD5_PREFIX = /^[0-9a-f]{32}/;

async function knownMd5s(id: string, hash: string | null): Promise<string[]> {
  const raw = await getMeta(db, EARLIER_MD5S + id);
  let earlier: string[] = [];
  try {
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    if (Array.isArray(parsed)) earlier = parsed.filter((m): m is string => typeof m === "string");
  } catch {
    earlier = [];
  }
  const own = hash !== null && hash.length > 32 && MD5_PREFIX.test(hash) ? [hash.slice(0, 32)] : [];
  return [...new Set([...earlier, ...own])];
}

export type FlagField = "hidden" | "archived";

let flagQueue: Promise<unknown> = Promise.resolve();

export function queueFlagSync(ids: readonly string[], fields: readonly FlagField[], onlySet = false): Promise<number> {
  const run = flagQueue.then(() => readAndQueueFlags(ids, fields, onlySet));
  flagQueue = run.catch(() => undefined);
  return run;
}

async function readAndQueueFlags(ids: readonly string[], fields: readonly FlagField[], onlySet: boolean): Promise<number> {
  const userId = signedInUser();
  const server = serverUrl();
  if (userId === null || server === null || ids.length === 0) return 0;
  let queued = 0;
  for (const row of await localFlagStates(db, ids)) {
    const edit: ServerEdit = {};
    for (const field of fields) if (!onlySet || row[field] === 1) edit[field] = row[field] === 1;
    if (Object.keys(edit).length === 0) continue;
    const md5s = await knownMd5s(row.id, row.hash);
    if (md5s.length > 0) queued += await queueServerEdit({ server, userId, md5s }, edit);
  }
  return queued;
}

async function judge(error: unknown, account: Account): Promise<Failure> {
  if (error instanceof ContractError || error instanceof UnsendableEdit) return "refused";
  if (error instanceof NotSignedIn || error instanceof TypeError) return "outage";
  if (error instanceof ApiError && error.status === 401) return "outage";
  return judgeFailure(error, () => serverAnswers(clientFor(account)));
}

export class AccountChanged extends Error {
  constructor() {
    super(t("editErrors.accountChanged"));
    this.name = "AccountChanged";
  }
}

export type Account = { server: string; userId: number };

export function clientFor(account: Account, send: typeof fetch = nativeFetch): ApiClient {
  const stillSignedIn = () => {
    if (serverUrl() !== account.server || signedInUser() !== account.userId) throw new AccountChanged();
  };
  const guarded = createApiClient({
    baseUrl: () => {
      stillSignedIn();
      return account.server;
    },
    tokens: {
      getAccessToken: () => {
        stillSignedIn();
        return accessToken();
      },
      getRefreshToken: () => {
        stillSignedIn();
        return sessionTokens.getRefreshToken();
      },
      setAccessToken: () => undefined,
      setAccessTokenFor: (refresh, token) => sessionTokens.setAccessTokenFor?.(refresh, token) ?? false,
      renewedFrom: (sent, stored) => sessionTokens.renewedFrom?.(sent, stored) ?? false,
      clearTokens: () => undefined,
    },
    fetch: (input, init) => {
      try {
        stillSignedIn();
      } catch (error) {
        return Promise.reject(error);
      }
      return send(input, init);
    },
  });
  return forUser(guarded, account.userId);
}

async function sendKeywords(api: ApiClient, hash: string, change: z.infer<typeof KeywordChange>): Promise<void> {
  const current = await serverCall(() => endpoints.fetchPhotoTags(api, hash));
  const have = new Map(current.map(tag => [norm(tag.name), tag]));
  for (const name of change.remove) {
    const tag = have.get(norm(name));
    if (tag) await serverCall(() => endpoints.removePhotosFromTag(api, tag.id, [hash]));
  }
  for (const name of change.add) {
    if (have.has(norm(name)) || name.trim() === "") continue;
    const tag = await serverCall(() => endpoints.createTag(api, name.trim()));
    await serverCall(() => endpoints.addPhotosToTag(api, tag.id, [hash]));
  }
}

async function serverHash(api: ApiClient, md5s: readonly string[], userId: number): Promise<string | null> {
  for (const md5 of md5s) {
    const exists = await serverCall(() => endpoints.uploadExists(api, md5, userId));
    if (exists.exists) return `${md5}${userId}`;
  }
  return null;
}

export type EditField = EditPayload["field"];
export type FieldValue = EditPayload["value"];

export async function sendEdit(payload: EditPayload, api: ApiClient = clientFor(payload)): Promise<"sent" | "not-on-server"> {
  const { md5s, userId, field, value } = payload;
  const hash = await serverHash(api, md5s, userId);
  if (hash === null) return "not-on-server";
  await sendField(api, hash, field, value);
  return "sent";
}

export async function sendField(api: ApiClient, hash: string, field: EditField, value: FieldValue): Promise<void> {
  if (field === "rating" && typeof value === "number") {
    await serverCall(() => endpoints.setPhotoRating(api, hash, value));
  } else if (field === "caption" && typeof value === "string") {
    await serverCall(() => endpoints.savePhotoCaption(api, hash, value));
  } else if (field === "takenAt" && typeof value === "string") {
    await serverCall(() => endpoints.setPhotoTimestamp(api, hash, value));
  } else if (field === "keywords" && value !== null && typeof value === "object" && "add" in value) {
    await sendKeywords(api, hash, value);
  } else if (field === "hidden" && typeof value === "boolean") {
    await serverCall(() => endpoints.setPhotosHidden(api, [hash], value));
  } else if (field === "archived" && typeof value === "boolean") {
    await serverCall(() => endpoints.setPhotosArchived(api, [hash], value));
  } else if (field === "location" && (value === null || (typeof value === "object" && "lat" in value))) {
    await serverCall(() => endpoints.updatePhoto(api, hash, { exif_gps_lat: value?.lat ?? null, exif_gps_lon: value?.lon ?? null }));
  } else {
    throw new UnsendableEdit(t("editErrors.unsendable", { field, type: typeof value }));
  }
}

class UnsendableEdit extends Error {}

let running = false;
let again = false;
const listeners = new Set<() => void>();
export type SyncReport = { sent: number; skipped: number; lastError: string | null };
const report: SyncReport = { sent: 0, skipped: 0, lastError: null };

export function editSyncReport(): SyncReport {
  return { ...report };
}

function notify(): void {
  for (const l of listeners) l();
}

export function onEditSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function drain(): Promise<void> {
  if (!inTauri) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      for (;;) {
        const userId = signedInUser();
        const server = serverUrl();
        if (userId === null || server === null) break;
        const entry = await claimOutboxEntry(db, Date.now(), { kind: EDIT_KIND, match: { server, userId } });
        if (!entry) break;
        const parsed = EditPayload.safeParse(outboxPayload(entry));
        if (!parsed.success) {
          await rejectOutboxEntry(db, entry.id, t("editErrors.unreadable"));
          continue;
        }
        try {
          const outcome = await sendEdit(parsed.data);
          await completeOutboxEntry(db, entry.id);
          if (outcome === "sent") report.sent++;
          else report.skipped++;
          report.lastError = null;
        } catch (error) {
          if (error instanceof AccountChanged) {
            await requeueOutboxEntry(db, entry.id);
            break;
          }
          report.lastError = errorMessage(error);
          const failure = await judge(error, parsed.data);
          if (failure === "refused") {
            await rejectOutboxEntry(db, entry.id, errorMessage(error));
            continue;
          }
          await retryOutboxEntry(db, entry.id, errorMessage(error), Date.now(), undefined, { countAttempt: failure === "counted" });
          break;
        }
      }
    } while (again);
  } finally {
    running = false;
    notify();
  }
}

export function wakeEditSync(): void {
  void drain().catch((e: unknown) => console.warn("[edits] sync:", e));
}

export type LastSwitch = { account: Account; at: number };

export async function lastSwitch(): Promise<LastSwitch | null> {
  const folder = await getMetaEntry(db, FOLDER_ACCOUNT_KEY);
  const value = folder?.value ?? null;
  const cut = value?.lastIndexOf("|") ?? -1;
  const id = value ? Number(value.slice(cut + 1)) : NaN;
  if (!value || cut <= 0 || !Number.isInteger(id) || folder?.updatedAt == null) return null;
  return { account: { server: value.slice(0, cut), userId: id }, at: folder.updatedAt };
}

function liveAccount(): Account | null {
  const server = serverUrl();
  const userId = signedInUser();
  return server !== null && userId !== null ? { server, userId } : null;
}

export async function adoptLegacyEdits(
  live: Account | null,
  switched: LastSwitch | null,
): Promise<{ adopted: number; parked: number }> {
  const pending = (await getMeta(db, ADOPTED_KEY)) === null;
  if (pending && live === null) return { adopted: 0, parked: 0 };
  const stored =
    pending && live !== null && switched !== null && switched.account.server === live.server && switched.account.userId === live.userId
      ? switched
      : null;
  let adopted = 0;
  let parked = 0;
  for (const entry of await outboxEntries(db, [EDIT_KIND])) {
    if (entry.state === "inflight") continue;
    const legacy = LegacyEditPayload.safeParse(outboxPayload(entry));
    if (!legacy.success) continue;
    const { md5, userId, field, value } = legacy.data;
    const account = stored?.account;
    if (stored !== null && account !== undefined && userId === account.userId && entry.created_at >= stored.at) {
      const payload = EditPayload.parse({
        server: account.server,
        md5s: [md5],
        userId,
        field,
        value: Array.isArray(value) ? { add: value, remove: [] } : value,
      });
      const key = `${account.server}|${md5}${userId}:${field}${field === "keywords" ? `:${entry.id}` : ""}`;
      if (await rewriteOutboxEntry(db, entry.id, payload, key)) adopted++;
    } else if (entry.state !== "rejected" || entry.last_error !== LEGACY_EDIT_MARKER) {
      await rejectOutboxEntry(db, entry.id, LEGACY_EDIT_MARKER);
      parked++;
    }
  }
  if (pending) await setMeta(db, ADOPTED_KEY, "1");
  return { adopted, parked };
}

async function adoptNow(): Promise<void> {
  await adoptLegacyEdits(liveAccount(), await lastSwitch());
}

export async function retryRejectedEdits(): Promise<number> {
  const n = await retryStuckOutbox(db);
  await adoptNow();
  wakeEditSync();
  return n;
}

export async function discardStuckEdits(): Promise<number> {
  return discardStuckOutbox(db, EDIT_KIND);
}

async function readFavoriteThreshold(): Promise<void> {
  const userId = signedInUser();
  if (userId === null) return;
  const user = await serverCall(() => endpoints.fetchUserSelfDetails(client, userId));
  await setMeta(db, META_FAVORITE_MIN_RATING, String(user.favorite_min_rating));
  await refreshFavorites(db);
}

let started = false;

export function startEditSync(): void {
  if (started || !inTauri) return;
  started = true;
  void resetInflightOutbox(db)
    .then(() => loadSession())
    .then(() => adoptNow())
    .then(() => deleteMetaWithoutAsset(db, EARLIER_MD5S))
    .catch(() => 0)
    .then(() => wakeEditSync());
  onSessionChange(() => {
    void adoptNow()
      .catch(() => undefined)
      .then(() => wakeEditSync());
    void readFavoriteThreshold().catch(() => undefined);
  });
  void readFavoriteThreshold().catch(() => undefined);
  window.setInterval(wakeEditSync, RETRY_EVERY_MS);
  window.addEventListener("online", wakeEditSync);
}

const countsStore = createLiveStore<OutboxCounts>({ pending: 0, inflight: 0, failed: 0, rejected: 0 });

export function useEditSyncCounts(): OutboxCounts {
  return countsStore.use("edit-outbox", ["outbox"], () =>
    inTauri ? outboxCounts(db, [EDIT_KIND]) : Promise.resolve({ pending: 0, inflight: 0, failed: 0, rejected: 0 }),
  )[0];
}

export type StuckEdits = { refused: number; gaveUp: number; parked: number };

const stuckStore = createLiveStore<StuckEdits>({ refused: 0, gaveUp: 0, parked: 0 });

export function useStuckEdits(): StuckEdits {
  return stuckStore.use("edit-outbox-stuck", ["outbox"], async () => {
    if (!inTauri) return { refused: 0, gaveUp: 0, parked: 0 };
    const [{ refused, gaveUp }, parked] = await Promise.all([
      countStuckOutbox(db, EDIT_KIND),
      countOutboxWithError(db, EDIT_KIND, LEGACY_EDIT_MARKER),
    ]);
    return { refused: refused - parked, gaveUp, parked };
  })[0];
}

