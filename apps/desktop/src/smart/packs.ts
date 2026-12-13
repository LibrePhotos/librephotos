import { clearEmbeddings, clearTexts, type AppDatabase } from "@librephotos/local-db";
import { db } from "../db/database";
import { loadSettings, saveSettings, type SwitchName } from "../edits/settings";
import { inTauri, mlPackCancel, mlPackInstall, mlPackRemove, mlPackStatus, onPackStatus, smartRelease, textRelease } from "../ipc";
import { smartFeature, textFeature, type PackFeature } from "./state";

type Wiring = {
  feature: PackFeature;
  on: SwitchName;
  paused: SwitchName;
  deleting: SwitchName;
  release(): Promise<void>;
  clear(db: AppDatabase): Promise<void>;
};

export type PackSwitch = {
  feature: PackFeature;
  start(): Promise<void>;
  turnOn(): Promise<void>;
  turnOff(removeFiles: boolean): Promise<void>;
  retry(): Promise<void>;
  cancel(): Promise<void>;
};

function createSwitch({ feature, on, paused, deleting, release, clear }: Wiring): PackSwitch {
  const { id } = feature;
  let listening: Promise<unknown> | null = null;
  let switching: Promise<void> = Promise.resolve();

  const refresh = async () => feature.setPack(await mlPackStatus(id));

  const install = async () => {
    const state = feature.state().pack?.state;
    if (state === "unavailable" || state === "ready" || state === "downloading") return;
    await mlPackInstall(id);
    await refresh();
  };

  const inTurn = (work: () => Promise<void>): Promise<void> => {
    const run = switching.then(work);
    switching = run.catch(() => undefined);
    return run;
  };

  const deleteEverything = async () => {
    await mlPackRemove(id);
    if (inTauri) await clear(db);
    await saveSettings({ [deleting]: false });
  };

  const goOn = async () => {
    const settings = await loadSettings();
    if (settings[deleting]) {
      await saveSettings({ [on]: false });
      await deleteEverything();
      return;
    }
    feature.setEnabled(settings[on]);
    await refresh();
    if (settings[on] && !settings[paused]) await install();
  };

  return {
    feature,
    start: () =>
      inTurn(async () => {
        try {
          if (!inTauri) return;
          listening ??= onPackStatus(feature.setPack);
          await listening;
          await goOn();
        } finally {
          await refresh();
        }
      }),
    turnOn: () =>
      inTurn(async () => {
        await saveSettings({ [deleting]: false, [paused]: false, [on]: true });
        feature.setEnabled(true);
        await refresh();
        await install();
      }),
    turnOff: removeFiles => {
      feature.setEnabled(false);
      return inTurn(async () => {
        feature.setEnabled(false);
        await saveSettings({ [deleting]: removeFiles, [on]: false });
        try {
          await mlPackCancel(id);
          await release();
          if (removeFiles) await deleteEverything();
        } finally {
          await refresh();
        }
      });
    },
    retry: async () => {
      feature.setFailed(null);
      await saveSettings({ [paused]: false });
      await install();
    },
    cancel: async () => {
      await saveSettings({ [paused]: true });
      await mlPackCancel(id);
    },
  };
}

export const smartSearchSwitch = createSwitch({
  feature: smartFeature,
  on: "smartSearch",
  paused: "smartPaused",
  deleting: "smartDeleting",
  release: smartRelease,
  clear: clearEmbeddings,
});

export const pictureTextSwitch = createSwitch({
  feature: textFeature,
  on: "textInPictures",
  paused: "textInPicturesPaused",
  deleting: "textInPicturesDeleting",
  release: textRelease,
  clear: clearTexts,
});
