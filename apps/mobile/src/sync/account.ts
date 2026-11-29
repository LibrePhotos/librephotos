import { localDataAccount, logoutPending, markLogoutPending, wipeLocalData, type AppDatabase } from "@librephotos/local-db";
import { stopSync } from "./orchestrator";

export type Account = { serverUrl: string; userId: number };

export type PendingFlag = {
  set: () => Promise<void>;
  clear: () => Promise<void>;
  isPending: () => Promise<boolean>;
};

export type AccountSeams = {
  forgetFiles?: () => Promise<void>;
  beforeActive?: () => Promise<void>;
  clearTokens?: () => Promise<void>;
  tellServer?: () => Promise<boolean>;
  tokensGone?: () => Promise<boolean>;
  pendingFlag?: PendingFlag;
};

export type Finished = "done" | "retrying" | "stranded";

export type Resumed =
  | "loggedOut"
  | "loggedOutNotTold"
  | "logoutUnfinished"
  | "logoutStranded"
  | "entered"
  | "signedOut";

export type LogoutResult = { told: boolean; finished: Finished };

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

async function tell(seams: AccountSeams): Promise<boolean> {
  return seams.tellServer ? await seams.tellServer().catch(() => false) : true;
}

async function markPending(db: AppDatabase, seams: AccountSeams): Promise<boolean> {
  const flag = seams.pendingFlag;
  const flagged = flag ? await attempt(() => flag.set()) : false;
  const marked = await attempt(() => markLogoutPending(db));
  return flagged || marked;
}

async function isPending(db: AppDatabase, seams: AccountSeams): Promise<boolean> {
  if (await logoutPending(db)) return true;
  return (await seams.pendingFlag?.isPending()) ?? false;
}

function resumedOf(finished: Finished, told: boolean): Resumed {
  if (finished === "done") return told ? "loggedOut" : "loggedOutNotTold";
  return finished === "retrying" ? "logoutUnfinished" : "logoutStranded";
}

async function clearedTokens(seams: AccountSeams): Promise<boolean> {
  if (!(await attempt(seams.clearTokens))) return false;
  const gone = seams.tokensGone;
  return gone ? await gone().catch(() => false) : true;
}

async function finishLogout(db: AppDatabase, seams: AccountSeams, tokensCleared = false): Promise<Finished> {
  const cleared = tokensCleared || (await clearedTokens(seams));
  const forgot = await attempt(seams.forgetFiles);
  const wiped = await attempt(() => wipeLocalData(db, { keepLogoutPending: !(cleared && forgot) }));
  if (cleared && forgot && wiped) {
    const flag = seams.pendingFlag;
    return !flag || (await attempt(() => flag.clear())) ? "done" : "retrying";
  }
  return (await markPending(db, seams)) ? "retrying" : "stranded";
}

async function adopt(db: AppDatabase, account: Account, seams: AccountSeams, startedAt: number): Promise<boolean> {
  if (!isActiveAccount(account)) {
    active = null;
    await stopSync();
    const key = accountKey(account);
    if ((await isPending(db, seams)) || (await localDataAccount(db)) !== key) {
      await attempt(seams.forgetFiles);
      await wipeLocalData(db, { account: key });
      const flag = seams.pendingFlag;
      if (flag) await attempt(() => flag.clear());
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
    if (await isPending(db, seams)) {
      active = null;
      await stopSync();
      const told = await tell(seams);
      return resumedOf(await finishLogout(db, seams), told);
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
    const flag = seams.pendingFlag;
    const flagged = flag ? await attempt(() => flag.set()) : false;
    const cleared = await clearedTokens(seams);
    const marked = (await attempt(() => markLogoutPending(db))) || flagged;
    await stopSync();
    if (!marked) {
      const finished = await finishLogout(db, seams, cleared);
      return { told: await tell(seams), finished };
    }
    const told = await tell(seams);
    return { told, finished: await finishLogout(db, seams, cleared) };
  });
}

export function endedByServer(db: AppDatabase, seams: AccountSeams = {}): Promise<Resumed> {
  stopAccepting();
  return serially(async (): Promise<Resumed> => {
    active = null;
    await stopSync();
    if (!(await isPending(db, seams))) return "signedOut";
    return resumedOf(await finishLogout(db, seams), true);
  });
}
