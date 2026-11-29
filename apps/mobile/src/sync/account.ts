import { localDataAccount, logoutPending, markLogoutPending, wipeLocalData, type AppDatabase } from "@librephotos/local-db";
import { stopSync } from "./orchestrator";

export type Account = { serverUrl: string; userId: number };

export type AccountSeams = {
  forgetFiles?: () => Promise<void>;
  beforeActive?: () => Promise<void>;
  clearTokens?: () => Promise<void>;
  tellServer?: () => Promise<boolean>;
};

export type Resumed = "loggedOut" | "logoutUnfinished" | "entered" | "signedOut";

export type LogoutResult = { told: boolean; complete: boolean };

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

async function attempt(step: (() => Promise<unknown>) | undefined): Promise<boolean> {
  if (!step) return true;
  try {
    await step();
    return true;
  } catch {
    return false;
  }
}

async function finishLogout(db: AppDatabase, seams: AccountSeams): Promise<boolean> {
  const cleared = await attempt(seams.clearTokens);
  const forgot = await attempt(seams.forgetFiles);
  const wiped = await attempt(() => wipeLocalData(db));
  if (cleared && forgot && wiped) return true;
  if (wiped) await attempt(() => markLogoutPending(db));
  return false;
}

async function adopt(db: AppDatabase, account: Account, seams: AccountSeams, startedAt: number): Promise<boolean> {
  if (!isActiveAccount(account)) {
    active = null;
    await stopSync();
    const key = accountKey(account);
    if ((await logoutPending(db)) || (await localDataAccount(db)) !== key) {
      await attempt(seams.forgetFiles);
      await wipeLocalData(db, key);
    }
  }
  if (leaves !== startedAt) return false;
  await seams.beforeActive?.();
  if (leaves !== startedAt) return false;
  active = account;
  return true;
}

export function enterAccount(db: AppDatabase, account: Account, seams: AccountSeams = {}): Promise<boolean> {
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
      return (await finishLogout(db, seams)) ? "loggedOut" : "logoutUnfinished";
    }
    const account = await readStored();
    if (!account) return "signedOut";
    return (await adopt(db, account, seams, startedAt)) ? "entered" : "signedOut";
  });
}

export function leaveAccount(db: AppDatabase, seams: AccountSeams = {}): Promise<LogoutResult> {
  stopAccepting();
  return serially(async (): Promise<LogoutResult> => {
    active = null;
    const marked = await attempt(() => markLogoutPending(db));
    await stopSync();
    const told = seams.tellServer ? await seams.tellServer().catch(() => false) : true;
    const complete = await finishLogout(db, seams);
    return { told, complete: marked && complete };
  });
}

export function endedByServer(db: AppDatabase, seams: AccountSeams = {}): Promise<Resumed> {
  stopAccepting();
  return serially(async (): Promise<Resumed> => {
    active = null;
    await stopSync();
    if (!(await logoutPending(db))) return "signedOut";
    return (await finishLogout(db, seams)) ? "loggedOut" : "logoutUnfinished";
  });
}
