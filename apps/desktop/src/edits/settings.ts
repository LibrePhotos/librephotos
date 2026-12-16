import { getMeta, setMeta } from "@librephotos/local-db";
import { useCallback } from "react";
import { db } from "../db/database";
import { createLiveStore } from "../db/live";
import { inTauri } from "../ipc";
import type { MetadataTarget } from "./metadataTarget";

export type { MetadataTarget };

export type AppSettings = {
  metadataTarget: MetadataTarget;
  onlineMaps: boolean;
  smartSearch: boolean;
  smartPaused: boolean;
  smartDeleting: boolean;
  textInPictures: boolean;
  textInPicturesPaused: boolean;
  textInPicturesDeleting: boolean;
};

export const DEFAULT_SETTINGS: AppSettings = {
  metadataTarget: "sidecar",
  onlineMaps: false,
  smartSearch: false,
  smartPaused: false,
  smartDeleting: false,
  textInPictures: false,
  textInPicturesPaused: false,
  textInPicturesDeleting: false,
};

const TARGET_KEY = "desktop_metadata_target";
const SWITCHES = {
  smartDeleting: "desktop_smart_deleting",
  smartPaused: "desktop_smart_paused",
  smartSearch: "desktop_smart_search",
  textInPictures: "desktop_text_in_pictures",
  textInPicturesPaused: "desktop_text_in_pictures_paused",
  textInPicturesDeleting: "desktop_text_in_pictures_deleting",
  onlineMaps: "desktop_online_maps",
} as const;
export type SwitchName = keyof typeof SWITCHES;
const SWITCH_NAMES: readonly SwitchName[] = [
  "smartDeleting",
  "smartPaused",
  "smartSearch",
  "textInPicturesDeleting",
  "textInPicturesPaused",
  "textInPictures",
  "onlineMaps",
];
const TARGETS: readonly MetadataTarget[] = ["sidecar", "file", "app"];

const isTarget = (v: string | null): v is MetadataTarget => v !== null && (TARGETS as readonly string[]).includes(v);

let browserSettings: AppSettings = DEFAULT_SETTINGS;

export async function loadSettings(): Promise<AppSettings> {
  if (!inTauri) return browserSettings;
  const isOn = async (name: SwitchName) => (await getMeta(db, SWITCHES[name])) === "1";
  const [target, smartDeleting, smartPaused, smartSearch, textInPicturesDeleting, textInPicturesPaused, textInPictures, onlineMaps] = await Promise.all([
    getMeta(db, TARGET_KEY),
    isOn("smartDeleting"),
    isOn("smartPaused"),
    isOn("smartSearch"),
    isOn("textInPicturesDeleting"),
    isOn("textInPicturesPaused"),
    isOn("textInPictures"),
    isOn("onlineMaps"),
  ]);
  return {
    metadataTarget: isTarget(target) ? target : DEFAULT_SETTINGS.metadataTarget,
    onlineMaps,
    smartSearch,
    smartPaused,
    smartDeleting,
    textInPictures,
    textInPicturesPaused,
    textInPicturesDeleting,
  };
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<void> {
  if (!inTauri) {
    browserSettings = { ...browserSettings, ...patch };
    store.clear();
    return;
  }
  if (patch.metadataTarget !== undefined) await setMeta(db, TARGET_KEY, patch.metadataTarget);
  for (const name of SWITCH_NAMES) {
    const on = patch[name];
    if (on !== undefined) await setMeta(db, SWITCHES[name], on ? "1" : "0");
  }
}

const store = createLiveStore<AppSettings>(DEFAULT_SETTINGS);

export function useAppSettings(): [AppSettings, (patch: Partial<AppSettings>) => Promise<void>] {
  const [settings, reload] = store.use("settings", ["app_meta"], loadSettings);
  const save = useCallback(
    async (patch: Partial<AppSettings>) => {
      await saveSettings(patch);
      reload();
    },
    [reload],
  );
  return [settings, save];
}

export const VIDEO_SIDECAR_LABEL = "editTarget.videoSidecar";

export const TARGET_LABEL = {
  sidecar: "editTarget.sidecar",
  file: "editTarget.file",
  app: "editTarget.app",
} as const satisfies Record<MetadataTarget, string>;
