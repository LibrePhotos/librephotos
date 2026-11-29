import { localDataAccount, logoutPending, markLogoutPending, wipeLocalData, type AppDatabase } from "@librephotos/local-db";
import { stopSync } from "./orchestrator";

export type Account = { serverUrl: string; userId: number };

export type AccountSeams = {
  forgetFiles?: () => Promise<void>;
  beforeActive?: () => Promise<void>;
  clearTokens?: () => Promise<void>;
  tellServer?: () => Promise<boolean>;
};

export type Resumed = "loggedOut" | "entered" | "signedOut";

export function accountKey(account: Account): string {
  return `${account.userId}@${account.serverUrl}`;
}

export function sameAccount(a: Account | null, b: Account | null): boolean {
  return a !== null && b !== null && accountKey(a) === accountKey(b);
}

let active: Account | null = null;
let leaves = 0;
let settled: Promise<unknown> = Promise.resolve();

export function activeAccount(): Account | null {
  return active;
}

export function isActiveAccount(account: Account): boolean {
  return sameAccount(active, account);
}

function serially<T>(step: () => Promise<T>): Promise<T> {
  const run = settled.then(step);
  settled = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function stopAccepting(): void {
  active = null;
  leaves += 1;
}

async function finishLogout(db: AppDatabase, seams: AccountSeams): Promise<void> {
  await seams.clearTokens?.();
  await seams.forgetFiles?.();
  await wipeLocalData(db);
}

async function adopt(db: AppDatabase, account: Account, seams: AccountSeams, startedAt: number): Promise<void> {
  if (!isActiveAccount(account)) {
    active = null;
    await stopSync();
    const key = accountKey(account);
    if ((await logoutPending(db)) || (await localDataAccount(db)) !== key) {
      await seams.forgetFiles?.();
      await wipeLocalData(db, key);
    }
  }
  if (leaves !== startedAt) return;
  await seams.beforeActive?.();
  if (leaves === startedAt) active = account;
}

export function enterAccount(db: AppDatabase, account: Account, seams: AccountSeams = {}): Promise<void> {
  const startedAt = leaves;
  return serially(() => adopt(db, account, seams, startedAt));
}

export function enterStoredAccount(
  db: AppDatabase,
  readStored: () => Promise<Account | null>,
  seams: AccountSeams = {}
): Promise<Resumed> {
  const startedAt = leaves;
  return serially(async (): Promise<Resumed> => {
    if (await logoutPending(db)) {
      active = null;
      await stopSync();
      await finishLogout(db, seams);
      return "loggedOut";
    }
    const account = await readStored();
    if (!account) return "signedOut";
    await adopt(db, account, seams, startedAt);
    return "entered";
  });
}

export function leaveAccount(db: AppDatabase, seams: AccountSeams = {}): Promise<boolean> {
  stopAccepting();
  return serially(async () => {
    active = null;
    await markLogoutPending(db);
    await stopSync();
    const told = seams.tellServer ? await seams.tellServer() : true;
    await finishLogout(db, seams);
    return told;
  });
}

export function endedByServer(db: AppDatabase, seams: AccountSeams = {}): Promise<Resumed> {
  stopAccepting();
  return serially(async (): Promise<Resumed> => {
    active = null;
    await stopSync();
    if (!(await logoutPending(db))) return "signedOut";
    await finishLogout(db, seams);
    return "loggedOut";
  });
}
