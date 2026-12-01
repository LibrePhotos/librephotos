import { ApiError, endpoints } from "@librephotos/api-client/core";
import {
  claimOutboxEntry,
  completeOutboxEntry,
  countOutboxWithError,
  discardOutboxWithError,
  enqueueOutboxEntry,
  getMeta,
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
import { inTauri } from "../ipc";
import { ContractError, errorMessage, isTransient, serverCall } from "../server/errors";
import { client, loadSession, onSessionChange, serverUrl, signedInUser } from "../server/session";

export const EDIT_KIND = "desktop_photo_edit";
const RETRY_EVERY_MS = 30_000;
export const LEGACY_EDIT_ERROR = "queued before the update for another account, so the app cannot tell which server it is for";
const ADOPTED_KEY = "desktop_edit_outbox_adopted";
const FOLDER_ACCOUNT_KEY = "folder_account";

const Md5 = z.string().regex(/^[0-9a-f]{32}$/);
const KeywordChange = z.object({ add: z.array(z.string()), remove: z.array(z.string()) });
const EditPayload = z.object({
  server: z.string().min(1),
  md5s: z.array(Md5).min(1),
  userId: z.number().int(),
  field: z.enum(["rating", "caption", "keywords", "takenAt"]),
  value: z.union([z.number(), z.string(), KeywordChange]),
});
const LegacyEditPayload = z.object({
  md5: Md5,
  userId: z.number().int(),
  field: z.enum(["rating", "caption", "keywords", "takenAt"]),
  value: z.union([z.number(), z.string(), z.array(z.string())]),
});
export type EditPayload = z.infer<typeof EditPayload>;
export type ServerEdit = { rating?: number; caption?: string; keywords?: string[]; takenAt?: string };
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

export async function queueServerEdit(target: EditTarget, edit: ServerEdit, keywordsBefore: readonly string[] | null = null): Promise<number> {
  const first = target.md5s[0];
  if (first === undefined) return 0;
  let queued = 0;
  for (const field of ["rating", "caption", "keywords", "takenAt"] as const) {
    const raw = edit[field];
    if (raw === undefined || (field === "takenAt" && raw === "")) continue;
    const value = Array.isArray(raw) ? keywordChange(keywordsBefore, raw) : raw;
    if (typeof value === "object" && value.add.length === 0 && value.remove.length === 0) continue;
    const payload = EditPayload.parse({ ...target, field, value });
    const key = `${target.server}|${first}${target.userId}:${field}`;
    await enqueueOutboxEntry(db, EDIT_KIND, payload, { key: field === "keywords" ? `${key}:${crypto.randomUUID()}` : key });
    queued++;
  }
  if (queued > 0) wakeEditSync();
  return queued;
}

function permanent(error: unknown): boolean {
  if (error instanceof ContractError) return true;
  return error instanceof ApiError && !isTransient(error);
}

export class AccountChanged extends Error {
  constructor() {
    super("the signed-in account changed while the edit was being sent");
    this.name = "AccountChanged";
  }
}

type Call = <T>(request: () => Promise<T>) => Promise<T>;

function asAccount(payload: Pick<EditPayload, "server" | "userId">): Call {
  return request => {
    if (serverUrl() !== payload.server || signedInUser() !== payload.userId) return Promise.reject(new AccountChanged());
    return serverCall(request);
  };
}

async function sendKeywords(call: Call, hash: string, change: z.infer<typeof KeywordChange>): Promise<void> {
  const current = await call(() => endpoints.fetchPhotoTags(client, hash));
  const have = new Map(current.map(tag => [norm(tag.name), tag]));
  for (const name of change.remove) {
    const tag = have.get(norm(name));
    if (tag) await call(() => endpoints.removePhotosFromTag(client, tag.id, [hash]));
  }
  for (const name of change.add) {
    if (have.has(norm(name)) || name.trim() === "") continue;
    const tag = await call(() => endpoints.createTag(client, name.trim()));
    await call(() => endpoints.addPhotosToTag(client, tag.id, [hash]));
  }
}

async function serverHash(call: Call, md5s: readonly string[], userId: number): Promise<string | null> {
  for (const md5 of md5s) {
    const exists = await call(() => endpoints.uploadExists(client, md5, userId));
    if (exists.exists) return `${md5}${userId}`;
  }
  return null;
}

export async function sendEdit(payload: EditPayload): Promise<"sent" | "not-on-server"> {
  const { md5s, userId, field, value } = payload;
  const call = asAccount(payload);
  const hash = await serverHash(call, md5s, userId);
  if (hash === null) return "not-on-server";
  if (field === "rating" && typeof value === "number") {
    await call(() => endpoints.setPhotoRating(client, hash, value));
  } else if (field === "caption" && typeof value === "string") {
    await call(() => endpoints.savePhotoCaption(client, hash, value));
  } else if (field === "takenAt" && typeof value === "string") {
    await call(() => endpoints.setPhotoTimestamp(client, hash, value));
  } else if (field === "keywords" && typeof value === "object") {
    await sendKeywords(call, hash, value);
  } else {
    throw new UnsendableEdit(`a ${field} edit with a ${typeof value} value`);
  }
  return "sent";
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
          await rejectOutboxEntry(db, entry.id, "an entry this app cannot read");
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
          if (permanent(error) || error instanceof UnsendableEdit) {
            await rejectOutboxEntry(db, entry.id, errorMessage(error));
            continue;
          }
          await retryOutboxEntry(db, entry.id, errorMessage(error), Date.now(), undefined, { countAttempt: !isTransient(error) });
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

export type StoredAccount = { server: string; userId: number };

async function storedAccount(): Promise<StoredAccount | null> {
  const server = serverUrl();
  const userId = signedInUser();
  if (server !== null && userId !== null) return { server, userId };
  const folder = await getMeta(db, FOLDER_ACCOUNT_KEY);
  const cut = folder?.lastIndexOf("|") ?? -1;
  const id = folder ? Number(folder.slice(cut + 1)) : NaN;
  return folder && cut > 0 && Number.isInteger(id) ? { server: folder.slice(0, cut), userId: id } : null;
}

export async function adoptLegacyEdits(account: StoredAccount | null): Promise<{ adopted: number; parked: number }> {
  const once = (await getMeta(db, ADOPTED_KEY)) === null;
  let adopted = 0;
  let parked = 0;
  for (const entry of await outboxEntries(db, [EDIT_KIND])) {
    if (entry.state === "inflight") continue;
    const legacy = LegacyEditPayload.safeParse(outboxPayload(entry));
    if (!legacy.success) continue;
    const { md5, userId, field, value } = legacy.data;
    if (once && account !== null && userId === account.userId) {
      const payload = EditPayload.parse({
        server: account.server,
        md5s: [md5],
        userId,
        field,
        value: Array.isArray(value) ? { add: value, remove: [] } : value,
      });
      const key = `${account.server}|${md5}${userId}:${field}${field === "keywords" ? `:${entry.id}` : ""}`;
      if (await rewriteOutboxEntry(db, entry.id, payload, key)) adopted++;
    } else if (entry.state !== "rejected" || entry.last_error !== LEGACY_EDIT_ERROR) {
      await rejectOutboxEntry(db, entry.id, LEGACY_EDIT_ERROR);
      parked++;
    }
  }
  if (once) await setMeta(db, ADOPTED_KEY, "1");
  return { adopted, parked };
}

export async function retryRejectedEdits(): Promise<number> {
  const n = await retryStuckOutbox(db);
  await adoptLegacyEdits(await storedAccount());
  wakeEditSync();
  return n;
}

export async function discardParkedEdits(): Promise<number> {
  return discardOutboxWithError(db, EDIT_KIND, LEGACY_EDIT_ERROR);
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
    .then(async () => adoptLegacyEdits(await storedAccount()))
    .catch(() => 0)
    .then(() => wakeEditSync());
  onSessionChange(() => {
    wakeEditSync();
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

const parkedStore = createLiveStore<number>(0);

export function useParkedEditCount(): number {
  return parkedStore.use("edit-outbox-parked", ["outbox"], () =>
    inTauri ? countOutboxWithError(db, EDIT_KIND, LEGACY_EDIT_ERROR) : Promise.resolve(0),
  )[0];
}

