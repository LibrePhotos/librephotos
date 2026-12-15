import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { followLanguage, intlLocale, onLanguageChange, t } from "./i18n";
import { startColorScheme } from "./lib/colorScheme";
import { watchStartup } from "./lib/startupMarks";
import { onBackupWork, setLibraryAccount, setRootsBackup, startLibrary } from "./library/indexer";
import { startBackup, wakeBackup } from "./server/backup";
import { startEditSync } from "./edits/serverSync";
import { startTrashCleaner } from "./edits/localFlags";
import { pictureTextSwitch, smartSearchSwitch } from "./smart/packs";
import { loadSession, onSessionChange, serverUrl, signedInUser } from "./server/session";
import { inTauri, setNativeLanguage } from "./ipc";
import { getMeta, setMeta } from "@librephotos/local-db";
import { db } from "./db/database";
import { PREFERENCES_KEY, connectPreferences } from "./db/preferences";
import { invoke } from "@tauri-apps/api/core";
import "@librephotos/photo-editor/font/interfaceFont.css";
import "./styles.css";
import "./ui/ui.css";

followLanguage();
startColorScheme();
watchStartup();
startBackup();
startLibrary();
startEditSync();
void smartSearchSwitch.start().catch((e: unknown) => console.warn("[smart search]", e));
void pictureTextSwitch.start().catch((e: unknown) => console.warn("[text in pictures]", e));

function syncAccount(): void {
  const url = serverUrl();
  const userId = signedInUser();
  void setLibraryAccount(url !== null && userId !== null ? { url, userId } : null).catch((e: unknown) =>
    console.warn("[library] account:", e),
  );
}
if (inTauri) {
  void connectPreferences({
    read: () => getMeta(db, PREFERENCES_KEY),
    write: raw => setMeta(db, PREFERENCES_KEY, raw),
  });
  void setNativeLanguage(intlLocale()).catch(() => undefined);
  onLanguageChange(language => void setNativeLanguage(language).catch(() => undefined));
  onBackupWork(wakeBackup);
  onSessionChange(syncAccount);
  void loadSession()
    .catch(() => undefined)
    .then(syncAccount);
  startTrashCleaner();
  void invoke<{ backup: boolean }>("server_status").then(s => setRootsBackup(s.backup), () => undefined);
}

declare global {
  interface Window {
    __lpDbBench?: (opts?: { walkRoot?: string }) => Promise<Record<string, unknown>>;
    __lpDev?: () => Promise<typeof import("./library/dev").dev>;
  }
}
window.__lpDbBench = opts => import("./db/bench").then(m => m.runDbBench(opts));
window.__lpDev = () => import("./library/dev").then(m => m.dev);

const root = document.getElementById("root");
if (!root) throw new Error(t("errors.noRoot"));

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
