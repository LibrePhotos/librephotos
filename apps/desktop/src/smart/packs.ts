import { clearEmbeddings } from "@librephotos/local-db";
import { db } from "../db/database";
import { saveSettings, loadSettings } from "../edits/settings";
import { inTauri, mlPackCancel, mlPackInstall, mlPackRemove, mlPackStatus, onPackStatus, smartRelease } from "../ipc";
import { setPackStatus, setSmartEnabled, setSmartFailed, smartState, SMART_PACK } from "./state";

let listening: Promise<unknown> | null = null;
let switching: Promise<void> = Promise.resolve();

async function refresh(): Promise<void> {
  setPackStatus(await mlPackStatus(SMART_PACK));
}

async function install(): Promise<void> {
  const state = smartState().pack?.state;
  if (state === "unavailable" || state === "ready" || state === "downloading") return;
  await mlPackInstall(SMART_PACK);
  await refresh();
}

function inTurn(work: () => Promise<void>): Promise<void> {
  const run = switching.then(work);
  switching = run.catch(() => undefined);
  return run;
}

async function deleteEverything(): Promise<void> {
  await mlPackRemove(SMART_PACK);
  if (inTauri) await clearEmbeddings(db);
  await saveSettings({ smartDeleting: false });
}

async function continueSmartSearch(): Promise<void> {
  const { smartSearch, smartPaused, smartDeleting } = await loadSettings();
  if (smartDeleting) {
    await saveSettings({ smartSearch: false });
    await deleteEverything();
    return;
  }
  setSmartEnabled(smartSearch);
  await refresh();
  if (smartSearch && !smartPaused) await install();
}

export function startSmartSearch(): Promise<void> {
  return inTurn(async () => {
    try {
      if (!inTauri) return;
      listening ??= onPackStatus(setPackStatus);
      await listening;
      await continueSmartSearch();
    } finally {
      await refresh();
    }
  });
}

export function turnSmartSearchOn(): Promise<void> {
  return inTurn(async () => {
    await saveSettings({ smartDeleting: false, smartPaused: false, smartSearch: true });
    setSmartEnabled(true);
    await refresh();
    await install();
  });
}

export async function retrySmartSearch(): Promise<void> {
  setSmartFailed(null);
  await saveSettings({ smartPaused: false });
  await install();
}

export async function cancelSmartDownload(): Promise<void> {
  await saveSettings({ smartPaused: true });
  await mlPackCancel(SMART_PACK);
}

export function turnSmartSearchOff(removeFiles: boolean): Promise<void> {
  setSmartEnabled(false);
  return inTurn(async () => {
    setSmartEnabled(false);
    await saveSettings({ smartDeleting: removeFiles, smartSearch: false });
    try {
      await mlPackCancel(SMART_PACK);
      await smartRelease();
      if (removeFiles) await deleteEverything();
    } finally {
      await refresh();
    }
  });
}
