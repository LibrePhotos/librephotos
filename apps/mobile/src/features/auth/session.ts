import { userIdFromAccessToken } from "@librephotos/api-client";
import type { AppDatabase } from "@librephotos/local-db";
import { openDb } from "@/db/client";
import { serverStorage, tokenStorage } from "@/lib/tokenStorage";
import { enterAccount, enterStoredAccount, leaveAccount, pauseAccount, type Account } from "@/sync/account";
import { deleteThumbFiles } from "@/sync/thumb-prefetch";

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

export async function startSession(serverUrl: string | null, access: string, refresh: string): Promise<void> {
  const db = await localDb();
  const account = accountOf(serverUrl, access, refresh);
  const storeTokens = () => tokenStorage.setTokens(access, refresh);
  if (account) {
    await enterAccount(db, account, { forgetFiles: deleteThumbFiles, beforeActive: storeTokens });
  } else {
    await leaveAccount(db, { forgetFiles: deleteThumbFiles });
    await storeTokens();
  }
}

export function resumeStoredSession(db: AppDatabase): Promise<void> {
  return enterStoredAccount(db, storedAccount, { forgetFiles: deleteThumbFiles });
}

export async function endSession(): Promise<void> {
  const db = await localDb();
  await leaveAccount(db, {
    beforeWipe: async () => {
      await tokenStorage.clearTokens();
    },
    forgetFiles: deleteThumbFiles,
  });
}

export function suspendSession(): Promise<void> {
  return pauseAccount();
}
