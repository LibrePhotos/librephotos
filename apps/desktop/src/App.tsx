import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AddFileToLocalAlbum } from "./albums/AlbumPicker";
import { Filmstrip } from "./chrome/Filmstrip";
import { InfoPanel } from "./chrome/InfoPanel";
import { ServerInfoPanel } from "./chrome/ServerInfoPanel";
import { asksBeforeDelete, stopAskingBeforeDelete } from "./chrome/deleteConfirm";
import { ConfirmDelete, DropOverlay, EmptyState, FolderAccessHint, Toasts, useToasts } from "./chrome/Overlays";
import { ShortcutsOverlay } from "./chrome/ShortcutsOverlay";
import { viewerCommand, type ViewerCommand } from "./chrome/viewerKeys";
import { TopBar, type TopBarActions } from "./chrome/TopBar";
import { canEdit } from "@librephotos/photo-editor/engine/canEdit";
import {
  chooseDefaultViewer,
  clearThumbnailCache,
  copyImage,
  inTauri,
  initialPath,
  listFolder,
  onOpenRequest,
  openServerPage,
  prewarmThumbs,
  rememberFolder,
  revealInFolder,
  trashFile,
  withoutRecycleBin,
  type FileEntry,
} from "./ipc";
import { useLanguage, useT } from "./i18n";
import { baseName, folderOf, formatBytes } from "./lib/format";
import { errorText } from "./lib/infoCache";
import { setPreferences, usePreferences } from "./db/preferences";
import { setViewerShowing } from "./lib/colorScheme";
import { addLibraryRoot, libraryStatus, serverUploadFile, type LibraryFile } from "./library/api";
import { moveToTrash, restoreFromTrash, setArchived, setHidden } from "./edits/localFlags";
import { useLibraryStatus, useServerStatus } from "./library/hooks";
import { LibraryView } from "./library/LibraryView";
import { contractErrorText, onContractError } from "./server/errors";
import { TRASH_KEY, focusWindow, isLinux, onFileDrop, onFullscreenChange, pickFile, pickFolderAccess, setFullscreen, setWindowTitle } from "./platform";
import { Slideshow } from "./stage/Slideshow";
import { selectedLiveText, useLiveText } from "./stage/liveTextBlocks";
import { Stage, useNeighbours, type StageHandle } from "./stage/Stage";
import { toggleStageVideo } from "./stage/videoPlayback";
import { inPhotoLane, onLateSyncProblem, type PhotoEdit, type SaveResult } from "./edits/photoEdits";
import { useServerEditable } from "./edits/serverEdits";
import { exportPicture } from "./edits/exportPicture";
import { turnPicture, useShownEdits } from "./edits/pictureEdits";
import { withShownEdits } from "./edits/shownEdit";
import { leaveEditor } from "./editor/leaveGuard";
import { LazyPhotoEditor } from "./editor/LazyPhotoEditor";
import { useEditable, type EditControls } from "./edits/useEditable";
import { peekServerPhoto, useAccountMatches } from "./viewer/serverPhoto";
import { linkedServerEntry } from "./viewer/serverActions";
import { canTrashOnServer, setServerTrashed, trashFactsOf } from "./viewer/serverTrash";
import { isServerEntry, withWholeList, type ServerEntry, type ViewerSource } from "./viewer/source";
import "./chrome/edit/Edit.css";
import "./App.css";

type View = { folder: string; files: FileEntry[]; index: number; limited: boolean };

const IDLE_MS = 2500;
const PREWARM_DELAY_MS = 2000;
const APP_NAME = "LibrePhotos Viewer";

const clampIndex = (i: number, n: number) => Math.max(0, Math.min(n - 1, i));

export function nearestFirst(files: FileEntry[], index: number): string[] {
  const out: string[] = [];
  for (let d = 0; out.length < files.length && d <= files.length; d++) {
    const after = files[index + d];
    if (after) out.push(after.path);
    const before = d > 0 ? files[index - d] : undefined;
    if (before) out.push(before.path);
  }
  return out;
}

function withFileAt(view: View, file: FileEntry, at: number): View {
  if (view.files.some(f => f.path === file.path)) return view;
  const pos = Math.max(0, Math.min(at, view.files.length));
  const files = [...view.files.slice(0, pos), file, ...view.files.slice(pos)];
  return { ...view, files, index: pos };
}

function withoutFile(view: View, path: string): View {
  const at = view.files.findIndex(f => f.path === path);
  if (at < 0) return view;
  const files = view.files.filter((_, i) => i !== at);
  const index = at < view.index ? view.index - 1 : Math.min(view.index, files.length - 1);
  return { ...view, files, index: Math.max(0, index) };
}

function useIdle(ms: number, keepAwake: () => boolean): { idle: boolean; hideNow(): void; wake(): void } {
  const [idle, setIdle] = useState(false);
  const timer = useRef(0);
  const keep = useRef(keepAwake);
  keep.current = keepAwake;
  const arm = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(function tick() {
      if (keep.current()) timer.current = window.setTimeout(tick, ms);
      else setIdle(true);
    }, ms);
  }, [ms]);
  useEffect(() => {
    let lastX = -1;
    let lastY = -1;
    const wake = (e: Event) => {
      if (e instanceof MouseEvent && e.type === "mousemove") {
        if (e.clientX === lastX && e.clientY === lastY) return;
        lastX = e.clientX;
        lastY = e.clientY;
      }
      setIdle(false);
      arm();
    };
    arm();
    window.addEventListener("mousemove", wake, { passive: true });
    window.addEventListener("mousedown", wake, { passive: true });
    window.addEventListener("wheel", wake, { passive: true });
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("mousedown", wake);
      window.removeEventListener("wheel", wake);
    };
  }, [arm]);
  const hideNow = useCallback(() => {
    window.clearTimeout(timer.current);
    setIdle(true);
  }, []);
  const wake = useCallback(() => {
    setIdle(false);
    arm();
  }, [arm]);
  return { idle, hideNow, wake };
}

export function App() {
  const t = useT();
  const language = useLanguage();
  const [view, setView] = useState<View | null>(null);
  const [mode, setMode] = useState<"viewer" | "library">("viewer");
  const [starting, setStarting] = useState(true);
  const [openError, setOpenError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [fullscreen, setFs] = useState(false);
  const [slideshow, setSlideshow] = useState(false);
  const [slideshowPaused, setSlideshowPaused] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [albumPicking, setAlbumPicking] = useState(false);
  const pendingSlideshow = useRef(false);
  const { slideshowSeconds } = usePreferences();
  const [confirmFile, setConfirmFile] = useState<FileEntry | null>(null);
  const [confirmPermanent, setConfirmPermanent] = useState(false);
  const [dropHover, setDropHover] = useState(false);
  const stageRef = useRef<StageHandle | null>(null);
  const overChrome = useRef(false);
  const slideshowEnteredFullscreen = useRef(false);
  const { toasts, push, dismiss } = useToasts();
  useEffect(() => onContractError(error => push(contractErrorText(error), "error")), [push]);
  useEffect(() => onLateSyncProblem(text => push(text, "error")), [push]);
  const { idle, hideNow: hideChromeNow, wake: showChrome } = useIdle(
    IDLE_MS,
    () => overChrome.current || confirmFile !== null || shortcutsOpen || (slideshow && slideshowPaused),
  );

  const shownEdits = useShownEdits();
  const files = useMemo(() => withShownEdits(view?.files ?? [], shownEdits), [view, shownEdits]);
  const [editing, setEditing] = useState<FileEntry | null>(null);
  const closeEditor = useCallback(() => setEditing(null), []);
  const index = view?.index ?? 0;
  const current = files[index] ?? null;
  const neighbours = useNeighbours(files, index);
  const onServer = isServerEntry(current);
  const { blocks: textBlocks, on: liveText, toggle: toggleLiveText } = useLiveText(mode === "viewer" ? current : null);
  const immersive = fullscreen || slideshow;
  const chromeHidden = immersive && idle && confirmFile === null;

  const openSeq = useRef(0);
  const hasView = useRef(false);
  hasView.current = view !== null && view.files.length > 0;
  const openPathNow = useCallback(
    async (path: string) => {
      const seq = ++openSeq.current;
      pendingSlideshow.current = false;
      try {
        const listing = await listFolder(path);
        if (seq !== openSeq.current) return;
        if (listing.files.length === 0) throw new Error(t("viewer.noPictures", { folder: listing.folder }));
        setView({ folder: listing.folder, files: listing.files, index: clampIndex(listing.index, listing.files.length), limited: listing.limited });
        setOpenError(null);
        setMode("viewer");
      } catch (err) {
        if (seq !== openSeq.current) return;
        const text = t("viewer.openFailed", { path, error: errorText(err) });
        if (hasView.current) push(text, "error");
        else setOpenError(text);
      } finally {
        if (seq === openSeq.current) setStarting(false);
      }
    },
    [push],
  );
  const openPath = useCallback(
    (path: string): Promise<void> =>
      new Promise(resolve => {
        leaveEditor(() => {
          setEditing(null);
          void openPathNow(path).then(resolve);
        });
      }),
    [openPathNow],
  );

  useEffect(() => {
    let live = true;
    let unlisten: (() => void) | null = null;
    onOpenRequest(path => {
      focusWindow();
      void openPath(path);
    })
      .then(fn => {
        if (!live) {
          fn();
          return null;
        }
        unlisten = fn;
        return initialPath();
      })
      .then(
        path => {
          if (!live) return;
          if (path) void openPath(path);
          else {
            setStarting(false);
            setMode("library");
          }
        },
        (err: unknown) => {
          if (!live) return;
          setOpenError(errorText(err));
          setStarting(false);
        },
      );
    return () => {
      live = false;
      unlisten?.();
    };
  }, [openPath]);

  useEffect(() => onFileDrop({ onHover: setDropHover, onDrop: path => void openPath(path) }), [openPath]);

  useEffect(() => onFullscreenChange(setFs), []);

  const indexRef = useRef(index);
  indexRef.current = index;
  useEffect(() => {
    if (files.length < 2) return;
    const timer = window.setTimeout(() => {
      const local = files.filter(f => !isServerEntry(f) && !f.edit);
      if (local.length > 1) prewarmThumbs(nearestFirst(local, Math.min(indexRef.current, local.length - 1))).catch(() => undefined);
    }, PREWARM_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [files]);

  useEffect(() => setViewerShowing(mode === "viewer"), [mode]);
  useEffect(() => {
    if (mode === "library") setWindowTitle(t("viewer.windowTitle", { page: t("topmenu.library"), app: APP_NAME }));
    else setWindowTitle(current ? t("viewer.windowTitle", { page: current.name, app: APP_NAME }) : APP_NAME);
  }, [current, mode, language, t]);

  const onSaved = useCallback(
    (file: FileEntry, result: SaveResult, edit: PhotoEdit) => {
      if (result.modifiedMs !== file.modifiedMs) {
        setView(v =>
          v ? { ...v, files: v.files.map(f => (f.path === file.path ? { ...f, modifiedMs: result.modifiedMs } : f)) } : v,
        );
      }
      if (edit.takenAt !== undefined) push(t("viewer.savedDate", { name: file.name }));
    },
    [push],
  );
  const onEditError = useCallback(
    (file: FileEntry, message: string) => push(t("viewer.saveFailed", { name: file.name, error: message }), "error"),
    [push],
  );
  const editable = useEditable(mode === "viewer" && !onServer ? current : null, { onSaved, onError: onEditError });
  const onServerEditError = useCallback((message: string) => push(t("viewer.serverSaveFailed", { error: message }), "error"), [push, t]);
  const serverEditable = useServerEditable(mode === "viewer" && onServer ? current : null, onServerEditError);
  const edits: EditControls = onServer ? serverEditable : editable;
  const libStatus = useLibraryStatus(mode === "viewer" && !onServer ? (current?.path ?? null) : null);
  const [server] = useServerStatus();
  const libFile = libStatus?.file ?? null;
  const linked = useMemo(
    () =>
      onServer || !server.connected || libFile?.remote !== "present" || !libFile.md5 || server.userId === null
        ? null
        : linkedServerEntry(current, `${libFile.md5}${server.userId}`, { server: server.url, userId: server.userId }),
    [onServer, server.connected, server.url, server.userId, libFile, current],
  );
  const openFromLibrary = useCallback((source: ViewerSource) => {
    const list = source.files;
    pendingSlideshow.current = false;
    if (list.length === 0) return;
    const seq = ++openSeq.current;
    pendingSlideshow.current = source.slideshow === true;
    setView({ folder: source.title, files: list, index: clampIndex(source.index, list.length), limited: false });
    setOpenError(null);
    setMode("viewer");
    source.more?.then(
      whole => setView(v => (v && openSeq.current === seq ? { ...v, ...(withWholeList(v, list, whole) ?? v) } : v)),
      () => undefined,
    );
  }, []);
  const addFolderToLibrary = useCallback(() => {
    if (!current || isServerEntry(current)) return;
    addLibraryRoot(folderOf(current.path)).then(
      root => push(t("viewer.addedToLibrary", { path: root.path })),
      (err: unknown) => push(t("viewer.addToLibraryFailed", { error: errorText(err) }), "error"),
    );
  }, [current, push]);
  const uploadToServer = useCallback(() => {
    if (!current) return;
    const name = current.name;
    serverUploadFile(current.path).then(
      r => push(r.state === "present" ? t("viewer.alreadyUploaded", { name }) : t("viewer.uploading", { name })),
      (err: unknown) => push(t("viewer.uploadFailed", { name, error: errorText(err) }), "error"),
    );
  }, [current, push]);

  const sameAccount = useAccountMatches(isServerEntry(current) ? current : null);
  const openInWeb = useCallback(() => {
    if (!isServerEntry(current)) return;
    openServerPage(`/photo/${current.server.imageHash}`).catch((err: unknown) => push(t("viewer.openWebFailed", { error: errorText(err) }), "error"));
  }, [current, push]);

  const go = useCallback((target: number | ((i: number) => number)) => {
    setView(v => {
      if (!v || v.files.length === 0) return v;
      const next = clampIndex(typeof target === "function" ? target(v.index) : target, v.files.length);
      return next === v.index ? v : { ...v, index: next };
    });
  }, []);
  const prev = useCallback(() => go(i => i - 1), [go]);
  const next = useCallback(() => go(i => i + 1), [go]);

  const toggleFullscreen = useCallback(
    (on?: boolean) => {
      const target = on ?? !fullscreen;
      setFs(target);
      showChrome();
      setFullscreen(target).catch((err: unknown) => {
        if (!inTauri) return;
        setFs(!target);
        push(t("viewer.fullscreenFailed", { error: errorText(err) }), "error");
      });
    },
    [fullscreen, push, showChrome],
  );

  const startSlideshow = useCallback(() => {
    if (!current) return;
    if (!fullscreen) {
      slideshowEnteredFullscreen.current = true;
      toggleFullscreen(true);
    }
    setSlideshow(true);
    setSlideshowPaused(false);
    hideChromeNow();
  }, [current, fullscreen, toggleFullscreen, hideChromeNow]);

  useEffect(() => {
    if (mode !== "viewer") pendingSlideshow.current = false;
    if (!pendingSlideshow.current || current === null) return;
    pendingSlideshow.current = false;
    startSlideshow();
  }, [mode, current, startSlideshow]);

  const stopSlideshow = useCallback(() => {
    setSlideshow(false);
    if (slideshowEnteredFullscreen.current) {
      slideshowEnteredFullscreen.current = false;
      toggleFullscreen(false);
    }
  }, [toggleFullscreen]);

  const trashOnServer = useCallback(
    async (file: ServerEntry) => {
      const at = files.findIndex(f => f.path === file.path);
      const seq = openSeq.current;
      try {
        if (!(await setServerTrashed(file, true))) {
          push(t("viewer.trashNotYours"), "error");
          return;
        }
        setView(v => (v && openSeq.current === seq ? withoutFile(v, file.path) : v));
        push(t("toasts.deletephoto", { count: 1 }), "info", {
          label: t("toasts.undo"),
          run: () => {
            setServerTrashed(file, false).then(
              restored => {
                if (!restored) {
                  push(t("viewer.noLongerInTrash"));
                  return;
                }
                setView(v => (v && openSeq.current === seq ? withFileAt(v, file, at) : v));
                push(t("viewer.restored", { count: 1 }));
              },
              (err: unknown) => push(t("viewer.restoreFailed", { error: errorText(err) }), "error"),
            );
          },
        });
      } catch (err) {
        push(t("viewer.trashFailed", { error: errorText(err) }), "error");
      }
    },
    [files, push],
  );

  const performDelete = useCallback(
    async (file: FileEntry) => {
      if (isServerEntry(file)) return trashOnServer(file);
      try {
        await inPhotoLane(file.path, () => trashFile(file.path));
        setView(v => (v ? withoutFile(v, file.path) : v));
        push(t("viewer.movedToTrash", { name: file.name, trash: t(TRASH_KEY) }));
      } catch (err) {
        push(t("viewer.deleteFailed", { name: file.name, error: errorText(err) }), "error");
      }
    },
    [push, trashOnServer],
  );

  const trashInApp = useCallback(
    async (file: FileEntry, lib: LibraryFile) => {
      const at = files.findIndex(f => f.path === file.path);
      const seq = openSeq.current;
      const moved = await moveToTrash([lib]);
      if (moved.done.length === 0) return;
      setView(v => (v && openSeq.current === seq ? withoutFile(v, file.path) : v));
      push(t("toasts.deletephoto", { count: 1 }), "info", {
        label: t("toasts.undo"),
        run: () => {
          restoreFromTrash([lib]).then(
            restored => {
              if (restored.done.length === 0) {
                push(t("viewer.noLongerInTrash"));
                return;
              }
              setView(v => (v && openSeq.current === seq ? withFileAt(v, file, at) : v));
              push(t("toasts.recoverphoto", { count: 1 }));
            },
            (err: unknown) => push(t("viewer.restoreFailed", { error: errorText(err) }), "error"),
          );
        },
      });
    },
    [files, push],
  );

  const restoreInViewer = useCallback(
    async (lib: LibraryFile) => {
      const restored = await restoreFromTrash([lib]);
      push(restored.done.length > 0 ? t("toasts.recoverphoto", { count: 1 }) : t("viewer.noLongerInTrash"));
    },
    [push],
  );

  const requestDelete = useCallback(
    (skipConfirm: boolean) => {
      if (!current) return;
      if (isServerEntry(current)) {
        if (!canTrashOnServer(current, trashFactsOf(peekServerPhoto(current)))) return;
        if (skipConfirm || !asksBeforeDelete()) void performDelete(current);
        else setConfirmFile(current);
        return;
      }
      const file = current;
      void (async () => {
        const lib = (await libraryStatus(file.path)).file;
        if (lib && lib.trashedMs !== null) return restoreInViewer(lib);
        if (lib) return trashInApp(file, lib);
        const permanent = (await withoutRecycleBin([file.path])).length > 0;
        setConfirmPermanent(permanent);
        if (!permanent && (skipConfirm || !asksBeforeDelete())) void performDelete(file);
        else setConfirmFile(file);
      })().catch((err: unknown) => push(t("viewer.trashFailed", { error: errorText(err) }), "error"));
    },
    [current, performDelete, push, restoreInViewer, trashInApp],
  );

  const toggleLocalFlag = useCallback(
    (lib: LibraryFile, flag: "hidden" | "archived") => {
      const on = !lib[flag];
      const set = flag === "hidden" ? setHidden : setArchived;
      const text =
        flag === "hidden"
          ? on
            ? t("toasts.hidephoto", { count: 1 })
            : t("toasts.unhidephoto", { count: 1 })
          : on
            ? t("toasts.archivephoto", { count: 1 })
            : t("toasts.unarchivephoto", { count: 1 });
      set([lib], on).then(
        () =>
          push(text, "info", {
            label: t("toasts.undo"),
            run: () => {
              set([lib], !on).catch((err: unknown) => push(t("selection.undoFailed", { error: errorText(err) }), "error"));
            },
          }),
        (err: unknown) => push(t(flag === "hidden" ? "serverMenu.hideFailed" : "serverMenu.archiveFailed", { error: errorText(err) }), "error"),
      );
    },
    [push],
  );

  const rotate = useCallback(
    (clockwise: boolean) => {
      const file = current;
      if (!file || file.kind === "video" || isServerEntry(file)) return;
      stageRef.current?.rotateView(clockwise ? 1 : -1);
      turnPicture(file.path, clockwise).then(
        modifiedMs => {
          if (modifiedMs === null) return;
          setView(v =>
            v ? { ...v, files: v.files.map(f => (f.path === file.path ? { ...f, modifiedMs } : f)) } : v,
          );
        },
        (err: unknown) => push(t("viewer.rotateFailed", { name: file.name, error: errorText(err) }), "error"),
      );
    },
    [current, push],
  );

  const copy = useCallback(() => {
    if (!current || current.kind === "video" || isServerEntry(current)) return;
    const name = current.name;
    copyImage(current.path, current.edit?.recipe ?? null).then(
      () => push(t("viewer.copied", { name })),
      (err: unknown) => push(t("viewer.copyFailed", { name, error: errorText(err) }), "error"),
    );
  }, [current, push]);

  const editCurrent = useCallback(() => {
    if (!current || current.kind === "video" || isServerEntry(current)) return;
    if (canEdit()) setEditing(current);
    else push(t("editor.unsupported.long"), "error");
  }, [current, push]);

  const exportCopy = useCallback(() => {
    if (!current?.edit) return;
    const { name } = current;
    exportPicture(current).then(
      path => push(t("viewer.exported", { name: baseName(path) })),
      (err: unknown) => push(t("viewer.exportFailed", { name, error: errorText(err) }), "error"),
    );
  }, [current, push]);

  const reveal = useCallback(() => {
    if (!current || isServerEntry(current)) return;
    revealInFolder(current.path).catch((err: unknown) => push(t("viewer.revealFailed", { error: errorText(err) }), "error"));
  }, [current, push]);

  const openDialog = useCallback(() => {
    pickFile().then(
      path => path && void openPath(path),
      (err: unknown) => push(t("viewer.fileDialogFailed", { error: errorText(err) }), "error"),
    );
  }, [openPath, push]);

  const showWholeFolder = useCallback(() => {
    if (!view || !current) return;
    const path = current.path;
    pickFolderAccess(view.folder)
      .then(async folder => {
        if (!folder) return;
        await rememberFolder(folder).catch(() => false);
        await openPath(path);
      })
      .catch((err: unknown) => push(t("viewer.folderDialogFailed", { error: errorText(err) }), "error"));
  }, [view, current, openPath, push]);

  const setDefaultViewer = useCallback(() => {
    chooseDefaultViewer().then(
      done => {
        if (done) push(t("viewer.defaultViewerSet"));
      },
      (err: unknown) => push(t(isLinux ? "viewer.defaultViewerFailed" : "viewer.defaultAppsFailed", { error: errorText(err) }), "error"),
    );
  }, [push]);

  const clearCache = useCallback(() => {
    clearThumbnailCache().then(
      bytes => push(t("viewer.cacheCleared", { size: formatBytes(bytes) })),
      (err: unknown) => push(t("viewer.cacheClearFailed", { error: errorText(err) }), "error"),
    );
  }, [push]);

  const actions: TopBarActions = {
    zoomIn: () => stageRef.current?.zoomIn(),
    zoomOut: () => stageRef.current?.zoomOut(),
    fit: () => stageRef.current?.home(),
    toggleActual: () => stageRef.current?.toggleActual(),
    rotate,
    remove: () => requestDelete(false),
    copy,
    edit: current && current.kind !== "video" && !onServer ? editCurrent : undefined,
    exportCopy: current?.edit ? exportCopy : undefined,
    reveal,
    toggleInfo: () => setInfoOpen(o => !o),
    toggleLiveText,
    slideshow: () => (slideshow ? stopSlideshow() : startSlideshow()),
    toggleFullscreen: () => toggleFullscreen(),
    open: openDialog,
    setDefaultViewer,
    clearCache,
    library: () => setMode("library"),
    addFolderToLibrary: libStatus && !libStatus.root && current && !onServer ? addFolderToLibrary : undefined,
    addToAlbum: libFile && !onServer ? () => setAlbumPicking(true) : undefined,
    localFlags:
      libFile && !onServer && current?.path === libFile.path
        ? {
            hidden: libFile.hidden,
            archived: libFile.archived,
            trashed: libFile.trashedMs !== null,
            toggleHidden: () => toggleLocalFlag(libFile, "hidden"),
            toggleArchived: () => toggleLocalFlag(libFile, "archived"),
          }
        : undefined,
    uploadToServer: server.connected && current && !onServer && libStatus?.file?.remote !== "present" ? uploadToServer : undefined,
    openInWeb: onServer && sameAccount ? openInWeb : undefined,
    toggleFavorite: edits.toggleFavorite,
    shortcuts: () => runCommand({ type: "shortcuts" }),
    pauseSlideshow: () => {
      setSlideshowPaused(p => !p);
      showChrome();
    },
    setSlideshowSeconds: seconds => setPreferences({ slideshowSeconds: seconds }),
    notify: push,
    openSource: openFromLibrary,
  };

  const runCommand = (command: ViewerCommand) => {
    switch (command.type) {
      case "prev":
        return prev();
      case "next":
        return next();
      case "first":
        return go(0);
      case "last":
        return go(files.length - 1);
      case "zoomIn":
        return actions.zoomIn();
      case "zoomOut":
        return actions.zoomOut();
      case "fit":
        return actions.fit();
      case "actualSize":
        return stageRef.current?.actualSize();
      case "toggleZoom":
        return actions.toggleActual();
      case "fullscreen":
        return toggleFullscreen();
      case "exitFullscreen":
        return toggleFullscreen(false);
      case "slideshow":
        return startSlideshow();
      case "pauseSlideshow":
        return actions.pauseSlideshow();
      case "stopSlideshow":
        return stopSlideshow();
      case "playPauseVideo":
        return toggleStageVideo();
      case "rate":
        if (edits.value) {
          void edits.save({ rating: command.stars === edits.value.rating ? 0 : command.stars });
        }
        return;
      case "delete":
        return requestDelete(command.skipConfirm);
      case "rotate":
        return rotate(command.clockwise);
      case "copy":
        return copy();
      case "open":
        return openDialog();
      case "edit":
        return editCurrent();
      case "favorite":
        edits.toggleFavorite();
        return;
      case "info":
        return setInfoOpen(o => !o);
      case "liveText":
        return toggleLiveText();
      case "library":
        return setMode("library");
      case "shortcuts":
        if (slideshow) setSlideshowPaused(true);
        return setShortcutsOpen(true);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (confirmFile || shortcutsOpen || editing) return;
    const target = e.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    if (target instanceof HTMLSelectElement && !slideshow) return;
    const command = viewerCommand(
      {
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        repeat: e.repeat,
        onVideo: !isLinux && target instanceof HTMLVideoElement,
      },
      { slideshow, video: current?.kind === "video", fullscreen, dialogOpen: document.querySelector("dialog[open]") !== null },
    );
    if (!command || (mode === "library" && command.type !== "shortcuts")) return;
    if (command.type === "copy" && selectedLiveText()) return;
    e.preventDefault();
    runCommand(command);
  };
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const chromeEnter = () => {
    overChrome.current = true;
  };
  const chromeLeave = () => {
    overChrome.current = false;
  };

  const className = [
    "app",
    (current !== null || starting) && "viewing",
    infoOpen && current !== null && !slideshow && "info-open",
    immersive && "immersive",
    chromeHidden && "chrome-hidden",
    slideshow && "slideshow-on",
  ]
    .filter(Boolean)
    .join(" ");

  if (mode === "library") {
    return (
      <div className="app">
        <LibraryView
          onOpen={openFromLibrary}
          onOpenPicture={openDialog}
          onBack={files.length > 0 ? () => setMode("viewer") : null}
          notify={push}
        />
        <Toasts toasts={toasts} onDismiss={dismiss} />
        {shortcutsOpen && <ShortcutsOverlay onClose={() => setShortcutsOpen(false)} />}
      </div>
    );
  }

  if (editing) {
    return (
      <div className="app">
        <LazyPhotoEditor key={editing.path} file={editing} onServer={linked !== null} notify={push} onClose={closeEditor} />
        <Toasts toasts={toasts} onDismiss={dismiss} />
      </div>
    );
  }

  return (
    <div className={className}>
      <TopBar
        file={current}
        index={index}
        count={files.length}
        infoOpen={infoOpen}
        fullscreen={fullscreen}
        favorite={current && edits.value ? edits.value.favorite : null}
        slideshow={slideshow ? { paused: slideshowPaused, seconds: slideshowSeconds } : null}
        linked={linked}
        liveText={liveText}
        actions={actions}
        onPointerEnter={chromeEnter}
        onPointerLeave={chromeLeave}
      />
      <div className="body">
        <main className="viewer">
          {current ? (
            slideshow ? (
              <Slideshow
                files={files}
                index={index}
                paused={slideshowPaused}
                seconds={slideshowSeconds}
                onAdvance={go}
                onStop={stopSlideshow}
              />
            ) : (
              <Stage
                file={current}
                neighbours={neighbours}
                handleRef={stageRef}
                hasPrev={index > 0}
                hasNext={index < files.length - 1}
                onPrev={prev}
                onNext={next}
                idle={idle}
                liveText={liveText ? textBlocks : null}
              />
            )
          ) : starting ? (
            <div className="stage" />
          ) : (
            <EmptyState
              error={openError ?? (view ? t("viewer.noMorePictures", { folder: view.folder }) : null)}
              onOpen={openDialog}
              onSetDefault={setDefaultViewer}
            />
          )}
          {view?.limited && current && !slideshow && <FolderAccessHint folder={view.folder} onAllow={showWholeFolder} />}
          {files.length > 0 && (
            <Filmstrip
              files={files}
              index={index}
              onSelect={go}
              onPointerEnter={chromeEnter}
              onPointerLeave={chromeLeave}
            />
          )}
        </main>
        {infoOpen && current && !slideshow && isServerEntry(current) && (
          <ServerInfoPanel file={current} edits={serverEditable} onClose={() => setInfoOpen(false)} notify={push} onOpen={openFromLibrary} />
        )}
        {infoOpen && current && !slideshow && !isServerEntry(current) && (
          <InfoPanel file={current} onClose={() => setInfoOpen(false)} editable={editable} notify={push} onOpen={openFromLibrary} />
        )}
      </div>
      <Toasts toasts={toasts} onDismiss={dismiss} />
      {confirmFile && (
        <ConfirmDelete
          file={confirmFile}
          label={confirmFile.name}
          permanent={confirmPermanent && !isServerEntry(confirmFile)}
          offerSkip={!confirmPermanent || isServerEntry(confirmFile)}
          onCancel={() => setConfirmFile(null)}
          onConfirm={dontAsk => {
            if (dontAsk) stopAskingBeforeDelete();
            setConfirmFile(null);
            void performDelete(confirmFile);
          }}
        />
      )}
      {albumPicking && libFile && <AddFileToLocalAlbum file={libFile} onClose={() => setAlbumPicking(false)} notify={push} />}
      {dropHover && <DropOverlay />}
      {shortcutsOpen && <ShortcutsOverlay onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}
