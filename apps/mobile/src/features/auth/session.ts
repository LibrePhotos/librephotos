import { Image } from "expo-image";
import { ApiError, endpoints, userIdFromAccessToken, type ApiClient } from "@librephotos/api-client";
import type { AppDatabase } from "@librephotos/local-db";
import { openDb } from "@/db/client";
import { logoutFlag, serverStorage, tokenStorage } from "@/lib/tokenStorage";
import {
  endedByServer,
  enterAccount,
  enterStoredAccount,
  leaveAccount,
  type Account,
  type AccountSeams,
  type LogoutResult,
  type Resumed,
} from "@/sync/account";
import { deleteThumbFiles } from "@/sync/thumb-prefetch";

export const TELL_SERVER_TIMEOUT_MS = 10_000;

export function userIdOf(access: string | null, refresh: string | null): number | null {
  return userIdFromAccessToken(access) ?? userIdFromAccessToken(refresh);
}

export function accountOf(serverUrl: string | null, access: string | null, refresh: string | null): Account | null {
  const userId = userIdOf(access, refresh);
  return serverUrl && userId !== null ? { serverUrl, userId } : null;
}

async function localDb(): Promise<AppDatabase> {
  return (await openDb()).db;
}

async function storedAccount(): Promise<Account | null> {
  const refresh = await tokenStorage.getRefreshToken();
  if (!refresh) return null;
  return accountOf(await serverStorage.get(), await tokenStorage.getAccessToken(), refresh);
}

async function forgetFiles(): Promise<void> {
  const steps: (() => Promise<unknown>)[] = [deleteThumbFiles, () => Image.clearDiskCache(), () => Image.clearMemoryCache()];
  const results = await Promise.allSettled(steps.map((step) => step()));
  const failed = results.find((result) => result.status === "rejected");
  if (failed) throw new Error("some cached files could not be deleted", { cause: failed.reason });
}

const forgetting: AccountSeams = {
  forgetFiles,
  pendingFlag: logoutFlag,
  clearTokens: async () => {
    await tokenStorage.clearTokens();
  },
};

export async function tellServerLoggedOut(
  client: ApiClient,
  refresh: string | null,
  timeoutMs = TELL_SERVER_TIMEOUT_MS
): Promise<boolean> {
  if (!refresh) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  const told = endpoints.logout(client, refresh).then(
    () => true,
    (error: unknown) => error instanceof ApiError && (error.status === 400 || error.status === 401)
  );
  try {
    return await Promise.race([told, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function startSession(serverUrl: string | null, access: string, refresh: string): Promise<boolean> {
  const db = await localDb();
  const account = accountOf(serverUrl, access, refresh);
  const storeTokens = () => tokenStorage.setTokens(access, refresh);
  if (account) return await enterAccount(db, account, { forgetFiles, pendingFlag: logoutFlag, beforeActive: storeTokens });
  const { finished } = await leaveAccount(db, { forgetFiles, pendingFlag: logoutFlag });
  if (finished !== "done") return false;
  await storeTokens();
  return true;
}

export function resumeStoredSession(db: AppDatabase): Promise<Resumed> {
  return enterStoredAccount(db, storedAccount, forgetting);
}

export type TellServer = (refresh: string | null) => Promise<boolean>;

async function storedRefresh(): Promise<string | null> {
  try {
    return await tokenStorage.getRefreshToken();
  } catch {
    return null;
  }
}

export async function endSession(tellServer: TellServer): Promise<LogoutResult> {
  const refresh = await storedRefresh();
  try {
    return await leaveAccount(await localDb(), { ...forgetting, tellServer: () => tellServer(refresh) });
  } catch {
    const flagged = await logoutFlag.set().then(
      () => true,
      () => false
    );
    await Promise.resolve(tokenStorage.clearTokens()).catch(() => undefined);
    return { told: false, finished: flagged ? "retrying" : "stranded" };
  }
}

export async function sessionEndedByServer(): Promise<Resumed> {
  try {
    return await endedByServer(await localDb(), forgetting);
  } catch {
    return "signedOut";
  }
}
