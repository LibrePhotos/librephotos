import type { UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { t } from "./i18n";
import { inTauri } from "./ipc";
import { isLinux, isMac, isWindows } from "./os";

export { isLinux, isMac };

export const IMAGE_EXTENSIONS = ["jpg", "jpeg", "jpe", "jfif", "png", "gif", "webp", "bmp", "tif", "tiff", "heic", "heif", "hif", "avif", "jxl"];
export const RAW_EXTENSIONS = ["dng", "cr2", "cr3", "nef", "nrw", "arw", "srf", "sr2", "orf", "rw2", "raf", "pef", "srw", "raw", "rwl", "3fr", "erf", "kdc", "mrw", "x3f"];
export const VIDEO_EXTENSIONS = ["mp4", "mov", "m4v", "webm", "mkv", "avi"];

export const TRASH_KEY = isWindows ? "platform.recycleBin" : "platform.trash";
export const SHOW_IN_FOLDER_KEY = isMac ? "showinfolder.macos" : isWindows ? "showinfolder.windows" : "showinfolder.linux";

export function pickerExtensions(extensions: string[], caseMatters: boolean): string[] {
  return caseMatters ? [...extensions, ...extensions.map(e => e.toUpperCase())] : extensions;
}

export function modKey(): string {
  return isMac ? "⌘" : t("platform.ctrl");
}

export function shortcut(key: string): string {
  return isMac ? `⌘${key}` : `${t("platform.ctrl")}+${key}`;
}

export function setWindowTitle(title: string): void {
  if (inTauri) void getCurrentWindow().setTitle(title).catch(() => undefined);
  else document.title = title;
}

export function setWindowTheme(theme: "light" | "dark" | null): Promise<void> {
  if (!inTauri) return Promise.resolve();
  return getCurrentWindow()
    .setTheme(theme)
    .catch(() => undefined);
}

export async function setFullscreen(on: boolean): Promise<void> {
  if (inTauri) {
    await getCurrentWindow().setFullscreen(on);
    return;
  }
  if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen();
  if (!on && document.fullscreenElement) await document.exitFullscreen();
}

export function onFullscreenChange(handler: (on: boolean) => void): () => void {
  if (!inTauri) {
    const listener = () => handler(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", listener);
    return () => document.removeEventListener("fullscreenchange", listener);
  }
  const win = getCurrentWindow();
  let unlisten: UnlistenFn | null = null;
  let disposed = false;
  void win
    .onResized(() => {
      void win.isFullscreen().then(handler, () => undefined);
    })
    .then(fn => {
      if (disposed) fn();
      else unlisten = fn;
    });
  return () => {
    disposed = true;
    unlisten?.();
  };
}

export function focusWindow(): void {
  if (!inTauri) return;
  const win = getCurrentWindow();
  void win
    .unminimize()
    .then(() => win.setFocus())
    .catch(() => undefined);
}

export function onWindowClose(ask: (close: () => void) => void): () => void {
  if (!inTauri) return () => undefined;
  const win = getCurrentWindow();
  let disposed = false;
  let unlisten: UnlistenFn | null = null;
  void win
    .onCloseRequested(event => {
      event.preventDefault();
      ask(() => void win.destroy());
    })
    .then(fn => {
      if (disposed) fn();
      else unlisten = fn;
    });
  return () => {
    disposed = true;
    unlisten?.();
  };
}

export async function pickFile(): Promise<string | null> {
  if (!inTauri) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const only = (extensions: string[]) => pickerExtensions(extensions, isLinux);
  const picked = await open({
    multiple: false,
    directory: false,
    title: t("platform.openPicture"),
    filters: [
      { name: t("platform.picturesAndVideos"), extensions: only([...IMAGE_EXTENSIONS, ...RAW_EXTENSIONS, ...VIDEO_EXTENSIONS]) },
      { name: t("platform.pictures"), extensions: only(IMAGE_EXTENSIONS) },
      { name: t("platform.rawPhotos"), extensions: only(RAW_EXTENSIONS) },
      { name: t("platform.videos"), extensions: only(VIDEO_EXTENSIONS) },
    ],
  });
  return typeof picked === "string" ? picked : null;
}

export async function pickFolderAccess(folder: string): Promise<string | null> {
  if (!inTauri) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ directory: true, multiple: false, defaultPath: folder, title: t("platform.showFolder") });
  return typeof picked === "string" ? picked : null;
}

export type DropHandlers = { onHover: (hovering: boolean) => void; onDrop: (path: string) => void };

export function onFileDrop({ onHover, onDrop }: DropHandlers): () => void {
  if (!inTauri) return () => undefined;
  let unlisten: UnlistenFn | null = null;
  let disposed = false;
  void getCurrentWebview()
    .onDragDropEvent(event => {
      const p = event.payload;
      if (p.type === "enter") onHover(p.paths.length > 0);
      else if (p.type === "leave") onHover(false);
      else if (p.type === "drop") {
        onHover(false);
        const first = p.paths[0];
        if (first) onDrop(first);
      }
    })
    .then(fn => {
      if (disposed) fn();
      else unlisten = fn;
    });
  return () => {
    disposed = true;
    unlisten?.();
  };
}
