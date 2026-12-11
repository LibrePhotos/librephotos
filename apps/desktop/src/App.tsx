import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Filmstrip } from "./chrome/Filmstrip";
import { InfoPanel } from "./chrome/InfoPanel";
import { ServerInfoPanel } from "./chrome/ServerInfoPanel";
import { asksBeforeDelete, stopAskingBeforeDelete } from "./chrome/deleteConfirm";
import { ConfirmDelete, DropOverlay, EmptyState, FolderAccessHint, Toasts, useToasts } from "./chrome/Overlays";
import { ShortcutsOverlay } from "./chrome/ShortcutsOverlay";
import { viewerCommand, type ViewerCommand } from "./chrome/viewerKeys";
import { TopBar, type TopBarActions } from "./chrome/TopBar";
import {
  clearThumbnailCache,
  copyImage,
  inTauri,
  initialPath,
  listFolder,
  onOpenRequest,
  openDefaultAppsSettings,
  openServerPage,
  prewarmThumbs,
  rememberFolder,
  revealInFolder,
  rotateFile,
  trashFile,
  type FileEntry,
} from "./ipc";
import { folderOf, formatBytes } from "./lib/format";
import { errorText } from "./lib/infoCache";
import { setPreferences, usePreferences } from "./db/preferences";
import { setViewerShowing } from "./lib/colorScheme";
import { addLibraryRoot, serverUploadFile } from "./library/api";
import { useLibraryStatus, useServerStatus } from "./library/hooks";
import { LibraryView } from "./library/LibraryView";
import { contractErrorText, onContractError } from "./server/errors";
import { TRASH, focusWindow, onFileDrop, onFullscreenChange, pickFile, pickFolderAccess, setFullscreen, setWindowTitle } from "./platform";
import { Slideshow } from "./stage/Slideshow";
import { Stage, useNeighbours, type StageHandle } from "./stage/Stage";
import { toggleStageVideo } from "./stage/videoPlayback";
import { inPhotoLane, onLateSyncProblem, type PhotoEdit, type SaveResult } from "./edits/photoEdits";
import { useServerEditable } from "./edits/serverEdits";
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
  const [view, setView] = useState<View | null>(null);
  const [mode, setMode] = useState<"viewer" | "library">("viewer");
  const [starting, setStarting] = useState(true);
  const [openError, setOpenError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [fullscreen, setFs] = useState(false);
  const [slideshow, setSlideshow] = useState(false);
  const [slideshowPaused, setSlideshowPaused] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const { slideshowSeconds } = usePreferences();
  const [confirmFile, setConfirmFile] = useState<FileEntry | null>(null);
  const [dropHover, setDropHover] = useState(false);
  const stageRef = useRef<StageHandle | null>(null);
  const overChrome = useRef(false);
  const slideshowEnteredFullscreen = useRef(false);
  const rotateChain = useRef<Promise<void>>(Promise.resolve());
  const { toasts, push, dismiss } = useToasts();
  useEffect(() => onContractError(error => push(contractErrorText(error), "error")), [push]);
  useEffect(() => onLateSyncProblem(text => push(text, "error")), [push]);
  const { idle, hideNow: hideChromeNow, wake: showChrome } = useIdle(
    IDLE_MS,
    () => overChrome.current || confirmFile !== null || shortcutsOpen || (slideshow && slideshowPaused),
  );

  const files = useMemo(() => view?.files ?? [], [view]);
  const index = view?.index ?? 0;
  const current = files[index] ?? null;
  const neighbours = useNeighbours(files, index);
  const onServer = isServerEntry(current);
  const immersive = fullscreen || slideshow;
  const chromeHidden = immersive && idle && confirmFile === null;

  const openSeq = useRef(0);
  const hasView = useRef(false);
  hasView.current = view !== null && view.files.length > 0;
  const openPath = useCallback(
    async (path: string) => {
      const seq = ++openSeq.current;
      try {
        const listing = await listFolder(path);
        if (seq !== openSeq.current) return;
        if (listing.files.length === 0) throw new Error(`No pictures or videos in ${listing.folder}`);
        setView({ folder: listing.folder, files: listing.files, index: clampIndex(listing.index, listing.files.length), limited: listing.limited });
        setOpenError(null);
        setMode("viewer");
      } catch (err) {
        if (seq !== openSeq.current) return;
        const text = `Couldn't open ${path}: ${errorText(err)}`;
        if (hasView.current) push(text, "error");
        else setOpenError(text);
      } finally {
        if (seq === openSeq.current) setStarting(false);
      }
    },
    [push],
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
      const local = files.filter(f => !isServerEntry(f));
      if (local.length > 1) prewarmThumbs(nearestFirst(local, Math.min(indexRef.current, local.length - 1))).catch(() => undefined);
    }, PREWARM_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [files]);

  useEffect(() => setViewerShowing(mode === "viewer"), [mode]);
  useEffect(() => {
    if (mode === "library") setWindowTitle(`Library - ${APP_NAME}`);
    else setWindowTitle(current ? `${current.name} - ${APP_NAME}` : APP_NAME);
  }, [current, mode]);

  const onSaved = useCallback(
    (file: FileEntry, result: SaveResult, edit: PhotoEdit) => {
      if (result.modifiedMs !== file.modifiedMs) {
        setView(v =>
          v ? { ...v, files: v.files.map(f => (f.path === file.path ? { ...f, modifiedMs: result.modifiedMs } : f)) } : v,
        );
      }
      if (edit.takenAt !== undefined) push(`Saved the date of ${file.name}`);
    },
    [push],
  );
  const onEditError = useCallback(
    (file: FileEntry, message: string) => push(`Couldn't save the change to ${file.name}: ${message}`, "error"),
    [push],
  );
  const editable = useEditable(mode === "viewer" && !onServer ? current : null, { onSaved, onError: onEditError });
  const onServerEditError = useCallback((message: string) => push(`Couldn't save the change on LibrePhotos: ${message}`, "error"), [push]);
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
    if (list.length === 0) return;
    const seq = ++openSeq.current;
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
      root => push(`Added ${root.path} to the library`),
      (err: unknown) => push(`Couldn't add the folder: ${errorText(err)}`, "error"),
    );
  }, [current, push]);
  const uploadToServer = useCallback(() => {
    if (!current) return;
    const name = current.name;
    serverUploadFile(current.path).then(
      r => push(r.state === "present" ? `${name} is already on LibrePhotos` : `Uploading ${name} to LibrePhotos`),
      (err: unknown) => push(`Couldn't upload ${name}: ${errorText(err)}`, "error"),
    );
  }, [current, push]);

  const sameAccount = useAccountMatches(isServerEntry(current) ? current : null);
  const openInWeb = useCallback(() => {
    if (!isServerEntry(current)) return;
    openServerPage(`/photo/${current.server.imageHash}`).catch((err: unknown) => push(`Couldn't open the web app: ${errorText(err)}`, "error"));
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
        push(`Fullscreen isn't available: ${errorText(err)}`, "error");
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
          push("Couldn't move the photo to the trash: it isn't yours or is already there", "error");
          return;
        }
        setView(v => (v && openSeq.current === seq ? withoutFile(v, file.path) : v));
        push("Moved 1 photo to the trash", "info", {
          label: "Undo",
          run: () => {
            setServerTrashed(file, false).then(
              restored => {
                if (!restored) {
                  push("The photo is no longer in the trash");
                  return;
                }
                setView(v => (v && openSeq.current === seq ? withFileAt(v, file, at) : v));
                push("Restored 1 photo");
              },
              (err: unknown) => push(`Couldn't restore the photo: ${errorText(err)}`, "error"),
            );
          },
        });
      } catch (err) {
        push(`Couldn't move the photo to the trash: ${errorText(err)}`, "error");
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
        push(`Moved ${file.name} to the ${TRASH}`);
      } catch (err) {
        push(`Couldn't delete ${file.name}: ${errorText(err)}`, "error");
      }
    },
    [push, trashOnServer],
  );

  const requestDelete = useCallback(
    (skipConfirm: boolean) => {
      if (!current) return;
      if (isServerEntry(current) && !canTrashOnServer(current, trashFactsOf(peekServerPhoto(current)))) return;
      if (skipConfirm || !asksBeforeDelete()) void performDelete(current);
      else setConfirmFile(current);
    },
    [current, performDelete],
  );

  const rotate = useCallback(
    (clockwise: boolean) => {
      const file = current;
      if (!file || file.kind === "video" || isServerEntry(file)) return;
      stageRef.current?.rotateView(clockwise ? 1 : -1);
      rotateChain.current = rotateChain.current.then(async () => {
        try {
          const modifiedMs = await inPhotoLane(file.path, () => rotateFile(file.path, clockwise));
          setView(v =>
            v ? { ...v, files: v.files.map(f => (f.path === file.path ? { ...f, modifiedMs } : f)) } : v,
          );
        } catch (err) {
          push(`Rotated in view only. Couldn't rotate ${file.name}: ${errorText(err)}`, "error");
        }
      });
    },
    [current, push],
  );

  const copy = useCallback(() => {
    if (!current || current.kind === "video" || isServerEntry(current)) return;
    const name = current.name;
    copyImage(current.path).then(
      () => push(`Copied ${name}`),
      (err: unknown) => push(`Couldn't copy ${name}: ${errorText(err)}`, "error"),
    );
  }, [current, push]);

  const reveal = useCallback(() => {
    if (!current || isServerEntry(current)) return;
    revealInFolder(current.path).catch((err: unknown) => push(`Couldn't show the folder: ${errorText(err)}`, "error"));
  }, [current, push]);

  const openDialog = useCallback(() => {
    pickFile().then(
      path => path && void openPath(path),
      (err: unknown) => push(`Couldn't open the file dialog: ${errorText(err)}`, "error"),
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
      .catch((err: unknown) => push(`Couldn't open the folder dialog: ${errorText(err)}`, "error"));
  }, [view, current, openPath, push]);

  const setDefaultViewer = useCallback(() => {
    openDefaultAppsSettings().catch((err: unknown) => push(`Couldn't open the default apps settings: ${errorText(err)}`, "error"));
  }, [push]);

  const clearCache = useCallback(() => {
    clearThumbnailCache().then(
      bytes => push(`Cleared the thumbnail cache (${formatBytes(bytes)})`),
      (err: unknown) => push(`Couldn't clear the thumbnail cache: ${errorText(err)}`, "error"),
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
    reveal,
    toggleInfo: () => setInfoOpen(o => !o),
    slideshow: () => (slideshow ? stopSlideshow() : startSlideshow()),
    toggleFullscreen: () => toggleFullscreen(),
    open: openDialog,
    setDefaultViewer,
    clearCache,
    library: () => setMode("library"),
    addFolderToLibrary: libStatus && !libStatus.root && current && !onServer ? addFolderToLibrary : undefined,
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
        if (edits.value && current?.kind !== "video") {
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
      case "favorite":
        if (current?.kind !== "video") edits.toggleFavorite();
        return;
      case "info":
        return setInfoOpen(o => !o);
      case "library":
        return setMode("library");
      case "shortcuts":
        if (slideshow) setSlideshowPaused(true);
        return setShortcutsOpen(true);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (confirmFile || shortcutsOpen) return;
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
        onVideo: target instanceof HTMLVideoElement,
      },
      { slideshow, video: current?.kind === "video", fullscreen, dialogOpen: document.querySelector("dialog[open]") !== null },
    );
    if (!command || (mode === "library" && command.type !== "shortcuts")) return;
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

  return (
    <div className={className}>
      <TopBar
        file={current}
        index={index}
        count={files.length}
        infoOpen={infoOpen}
        fullscreen={fullscreen}
        favorite={current && current.kind !== "video" && edits.value ? edits.value.favorite : null}
        slideshow={slideshow ? { paused: slideshowPaused, seconds: slideshowSeconds } : null}
        linked={linked}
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
              />
            )
          ) : starting ? (
            <div className="stage" />
          ) : (
            <EmptyState
              error={openError ?? (view ? `No more pictures in ${view.folder}` : null)}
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
          onCancel={() => setConfirmFile(null)}
          onConfirm={dontAsk => {
            if (dontAsk) stopAskingBeforeDelete();
            setConfirmFile(null);
            void performDelete(confirmFile);
          }}
        />
      )}
      {dropHover && <DropOverlay />}
      {shortcutsOpen && <ShortcutsOverlay onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}
