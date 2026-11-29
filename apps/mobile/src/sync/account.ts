import { localDataAccount, wipeLocalData, type AppDatabase } from "@librephotos/local-db";
import { stopSync } from "./orchestrator";

export type Account = { serverUrl: string; userId: number };

export type AccountSeams = {
  forgetFiles?: () => Promise<void>;
  beforeActive?: () => Promise<void>;
  beforeWipe?: () => Promise<void>;
};

export function accountKey(account: Account): string {
  return `${account.userId}@${account.serverUrl}`;
}

export function sameAccount(a: Account | null, b: Account | null): boolean {
  return a !== null && b !== null && accountKey(a) === accountKey(b);
}

let active: Account | null = null;
let settled: Promise<void> = Promise.resolve();

export function activeAccount(): Account | null {
  return active;
}

export function isActiveAccount(account: Account): boolean {
  return sameAccount(active, account);
}

function serially(step: () => Promise<void>): Promise<void> {
  const run = settled.then(step);
  settled = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function adopt(db: AppDatabase, account: Account, seams: AccountSeams): Promise<void> {
  if (!isActiveAccount(account)) {
    active = null;
    await stopSync();
    const key = accountKey(account);
    if ((await localDataAccount(db)) !== key) {
      await wipeLocalData(db, key);
      await seams.forgetFiles?.();
    }
  }
  await seams.beforeActive?.();
  active = account;
}

export function enterAccount(db: AppDatabase, account: Account, seams: AccountSeams = {}): Promise<void> {
  return serially(() => adopt(db, account, seams));
}

export function enterStoredAccount(
  db: AppDatabase,
  readStored: () => Promise<Account | null>,
  seams: AccountSeams = {}
): Promise<void> {
  return serially(async () => {
    const account = await readStored();
    if (account) await adopt(db, account, seams);
  });
}

export function leaveAccount(db: AppDatabase, seams: AccountSeams = {}): Promise<void> {
  active = null;
  return serially(async () => {
    active = null;
    await stopSync();
    await seams.beforeWipe?.();
    await wipeLocalData(db);
    await seams.forgetFiles?.();
  });
}

export function pauseAccount(): Promise<void> {
  active = null;
  return serially(async () => {
    active = null;
    await stopSync();
  });
}
