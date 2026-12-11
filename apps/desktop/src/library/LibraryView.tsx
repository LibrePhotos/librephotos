import {
  IconAlbum,
  IconAlertTriangle,
  IconArrowLeft,
  IconCloud,
  IconCloudCheck,
  IconCloudOff,
  IconCloudUpload,
  IconFilter,
  IconFolder,
  IconFolderOpen,
  IconFolderPlus,
  IconFolders,
  IconPhoto,
  IconPhotoPlus,
  IconSearch,
  IconSettings,
  IconX,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { prewarmThumbs, rememberFolder, revealInFolder } from "../ipc";
import { errorText } from "../lib/infoCache";
import { Button, Loader } from "../ui/Button";
import { Alert, Avatar, EmptyState, Progress } from "../ui/Display";
import { IconButton } from "../ui/IconButton";
import { Logo } from "../ui/Logo";
import { NavLink } from "../ui/NavLink";
import { PageHeader } from "../ui/PageHeader";
import { SegmentedControl } from "../ui/Toggles";
import { serverEntry, type ViewerSource } from "../viewer/source";
import { AlbumsView, type AlbumsRoute } from "../albums/AlbumsView";
import { useAccountKey } from "../albums/useServerPage";
import { serverUrl, signedInUser } from "../server/session";
import { addLibraryRoot, libraryByHashes, librarySearch, removeLibraryRoot, type LibraryFile, type Memory, type Root } from "./api";
import { BackupCard } from "./BackupCard";
import { FoldersPage, folderName } from "./FoldersPage";
import { Grid } from "./Grid";
import { dayKey } from "./dates";
import { FilterButton, SortButton, ViewOptionsButton } from "./GridToolbar";
import { useLibraryFiles, useLibraryProgress, useMemories, useRoots, useServerStatus, useViewPrefs } from "./hooks";
import { usePreferences } from "../db/preferences";
import { MemoriesStrip } from "./MemoriesStrip";
import { PAGE_TITLE, addedDayKey, hasOrder, isFlatView, memoryFiles, memoryTitle, type PhotosPage } from "./photosViews";
import { ViewEmptyState, ViewSwitcher } from "./ViewSwitcher";
import { isWithin } from "./indexer";
import { searchServer } from "./serverApi";
import type { ServerHit } from "./serverHit";
import { SelectButton, SelectionBar } from "./SelectionBar";
import { ServerPanel, hostOf } from "./ServerPanel";
import { SettingsPage } from "./SettingsPage";
import { useLibrarySelection } from "./useLibrarySelection";
import { NO_LIBRARY_FILTER, countActiveFilters, describeFilter, isSizeOrder, sameFilter, type LibraryFilter } from "./viewOptions";
import "./Library.css";
import { FILE_MANAGER, MOD_KEY } from "../platform";

const LOCAL_DEBOUNCE_MS = 120;
const SERVER_DEBOUNCE_MS = 350;
const PREWARM_DELAY_MS = 2500;
const SIZE_SAVE_PAUSE_MS = 500;
const STRIP_MEMORY_ITEMS = 30;
const PAGE_MEMORY_ITEMS = 200;

export type LibraryViewProps = {
  onOpen(source: ViewerSource): void;
  onOpenPicture(): void;
  onBack: (() => void) | null;
  notify(text: string, kind?: "error"): void;
};

export async function pickFolder(): Promise<string | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ directory: true, multiple: false, title: "Add a folder to the library" });
  if (typeof picked !== "string") return null;
  await rememberFolder(picked).catch(() => false);
  return picked;
}

type Search = {
  query: string;
  local: LibraryFile[] | null;
  fromServer: LibraryFile[];
  serverOnly: ServerHit[];
  serverBusy: boolean;
  serverError: string | null;
  localMs: number | null;
};

const NO_SEARCH: Search = { query: "", local: null, fromServer: [], serverOnly: [], serverBusy: false, serverError: null, localMs: null };

function useSearch(query: string, connected: boolean): Search {
  const [s, setS] = useState<Search>(NO_SEARCH);
  const seq = useRef(0);
  useEffect(() => {
    const q = query.trim();
    const mine = ++seq.current;
    if (!q) {
      setS(NO_SEARCH);
      return;
    }
    const local = window.setTimeout(() => {
      const t0 = performance.now();
      librarySearch(q).then(
        files => {
          if (mine === seq.current) setS(prev => ({ ...prev, query: q, local: files, localMs: performance.now() - t0 }));
        },
        () => undefined,
      );
    }, LOCAL_DEBOUNCE_MS);
    let server = 0;
    if (connected) {
      setS(prev => ({ ...prev, serverBusy: true, serverError: null }));
      server = window.setTimeout(() => {
        searchServer(q)
          .then(async hits => {
            const matches = await libraryByHashes(hits.map(h => h.imageHash));
            if (mine !== seq.current) return;
            const mapped = new Set(matches.map(m => m.hash));
            setS(prev => ({
              ...prev,
              query: q,
              fromServer: matches.map(m => m.file).filter(f => f.inLibrary),
              serverOnly: hits.filter(h => !mapped.has(h.imageHash)),
              serverBusy: false,
            }));
          })
          .catch((err: unknown) => {
            if (mine === seq.current) setS(prev => ({ ...prev, serverBusy: false, serverError: errorText(err), fromServer: [], serverOnly: [] }));
          });
      }, SERVER_DEBOUNCE_MS);
    } else {
      setS(prev => ({ ...prev, fromServer: [], serverOnly: [], serverBusy: false, serverError: null }));
    }
    return () => {
      window.clearTimeout(local);
      window.clearTimeout(server);
    };
  }, [query, connected]);
  return s;
}

type Page = "photos" | "albums" | "folders" | "server" | "settings";

type Place = { page: Page; rootId: string | null; albums: AlbumsRoute; account: string | null };

const HUB: AlbumsRoute = { view: "hub" };
let lastPlace: Place = { page: "photos", rootId: null, albums: HUB, account: null };
type Scope = "all" | "local" | "remote";

const photos = (n: number) => `${n.toLocaleString()} ${n === 1 ? "photo" : "photos"}`;

export function LibraryView({ onOpen, onOpenPicture, onBack, notify }: LibraryViewProps) {
  const account = useAccountKey();
  const remembered = lastPlace.account === account ? lastPlace : { ...lastPlace, albums: HUB };
  const [page, setPage] = useState<Page>(remembered.page);
  const [photosPage, setPhotosPage] = useState<PhotosPage>("all");
  const [rootId, setRootId] = useState<string | null>(remembered.rootId);
  const [albumRoute, setAlbumRoute] = useState<AlbumsRoute>(remembered.albums);
  const [albumAccount, setAlbumAccount] = useState(account);
  if (albumAccount !== account) {
    setAlbumAccount(account);
    setAlbumRoute(HUB);
  }
  useEffect(() => {
    lastPlace = { page, rootId, albums: albumRoute, account };
  }, [page, rootId, albumRoute, account]);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [roots, reloadRoots] = useRoots();
  const [prefs, savePrefs] = useViewPrefs();
  const [filterOverride, setFilterOverride] = useState<LibraryFilter | null>(null);
  const [savingFilter, setSavingFilter] = useState(false);
  const [sizeDraft, setSizeDraft] = useState<number | null>(null);
  const sizeTimer = useRef(0);
  const filter = filterOverride ?? prefs.defaultFilter;
  const view = rootId === null && photosPage !== "memories" ? photosPage : "all";
  const onMemories = rootId === null && photosPage === "memories";
  const libraryView = useMemo(
    () => (prefs.loaded && !onMemories ? { order: prefs.order, filter, photos: view } : null),
    [prefs.loaded, prefs.order, filter, view, onMemories],
  );
  const [files] = useLibraryFiles(rootId, libraryView);
  const { showMemories } = usePreferences();
  const showStrip = showMemories && rootId === null && view === "all" && page === "photos" && query.trim() === "";
  const memories = useMemories(onMemories ? PAGE_MEMORY_ITEMS : showStrip ? STRIP_MEMORY_ITEMS : null);
  const memoryList = useMemo(() => (onMemories ? memoryFiles(memories ?? []) : []), [onMemories, memories]);
  const photoSize = sizeDraft ?? prefs.photoSize;
  const progress = useLibraryProgress();
  const [status, reloadStatus] = useServerStatus();
  const search = useSearch(query, status.connected);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (rootId !== null && roots.length > 0 && !roots.some(r => r.id === rootId)) setRootId(null);
  }, [roots, rootId]);

  useEffect(() => {
    if (page === "albums" && account === null) setPage("photos");
  }, [page, account]);

  const searching = query.trim() !== "";
  const rootPath = rootId === null ? null : (roots.find(r => r.id === rootId)?.path ?? null);
  const shown = useMemo(() => {
    if (!searching) return files ?? [];
    const inRoot = (f: LibraryFile) => rootPath === null || isWithin(f.path, rootPath);
    const merged = new Map((search.local ?? []).filter(inRoot).map(f => [f.path, f]));
    for (const f of search.fromServer) if (inRoot(f)) merged.set(f.path, f);
    return [...merged.values()].sort((a, b) => b.takenMs - a.takenMs || b.name.localeCompare(a.name));
  }, [searching, files, search.local, search.fromServer, rootPath]);

  useEffect(() => {
    if (searching || shown.length < 2) return;
    const t = window.setTimeout(() => {
      prewarmThumbs(shown.map(f => f.path)).catch(() => undefined);
    }, PREWARM_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [shown, searching]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (e.key === "Escape" && document.activeElement === searchRef.current) {
        setQuery("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!searching) setScope("all");
  }, [searching]);

  const addFolder = useCallback(() => {
    pickFolder()
      .then(async path => {
        if (!path) return;
        const root = await addLibraryRoot(path);
        reloadRoots();
        notify(`Added ${folderName(root.path)} to the library`);
      })
      .catch((err: unknown) => notify(`Couldn't add the folder: ${errorText(err)}`, "error"));
  }, [notify, reloadRoots]);

  const removeRoot = useCallback(
    (root: Root) => {
      removeLibraryRoot(root.id).then(
        () => {
          reloadRoots();
          notify(`Removed ${folderName(root.path)} from the library. The files stay where they are.`);
        },
        (err: unknown) => notify(`Couldn't remove the folder: ${errorText(err)}`, "error"),
      );
    },
    [notify, reloadRoots],
  );

  const open = useCallback(
    (index: number) =>
      onOpen({ title: searching ? `“${query.trim()}”` : view === "all" ? "Library" : PAGE_TITLE[view], files: shown, index }),
    [onOpen, shown, searching, query, view],
  );
  const gridFiles = useMemo(() => (searching ? shown : (files ?? [])), [searching, shown, files]);
  const sel = useLibrarySelection(gridFiles, (searching && scope !== "remote") || (page === "photos" && !onMemories), `${page}|${photosPage}|${rootId}|${searching}`, notify);
  const selectionBar = (sel.selection.selecting || sel.job !== null) && (
    <SelectionBar sel={sel} total={gridFiles.length} connected={status.connected} notify={notify} />
  );
  const playMemory = useCallback((memory: Memory) => onOpen({ title: memoryTitle(memory), files: memory.files, index: 0 }), [onOpen]);

  const go = (next: Page, root: string | null = null) => {
    setPage(next);
    setRootId(root);
    setPhotosPage("all");
    setQuery("");
    if (next === "albums") setAlbumRoute(HUB);
  };

  const root = rootId === null ? null : (roots.find(r => r.id === rootId) ?? null);
  const fromServerCount = searching ? search.fromServer.filter(f => !(search.local ?? []).some(l => l.path === f.path)).length : 0;
  const indexing = progress !== null && (progress.walking || progress.pending > 0);
  const host = hostOf(status.url);
  const total = roots.reduce((n, r) => n + r.fileCount, 0);
  const days = useMemo(
    () => new Set((files ?? []).map(f => (view === "recent" ? addedDayKey(f) : dayKey(f.takenMs)))).size,
    [files, view],
  );

  useEffect(() => () => window.clearTimeout(sizeTimer.current), []);
  useEffect(() => {
    if (sizeDraft !== null && sizeDraft === prefs.photoSize) setSizeDraft(null);
  }, [sizeDraft, prefs.photoSize]);
  useEffect(() => {
    if (filterOverride !== null && sameFilter(filterOverride, prefs.defaultFilter)) setFilterOverride(null);
  }, [filterOverride, prefs.defaultFilter]);
  const changePhotoSize = (value: number) => {
    setSizeDraft(value);
    window.clearTimeout(sizeTimer.current);
    sizeTimer.current = window.setTimeout(() => {
      savePrefs({ photoSize: value }).catch((err: unknown) => notify(`Couldn't save the photo size: ${errorText(err)}`, "error"));
    }, SIZE_SAVE_PAUSE_MS);
  };
  const saveDefaultFilter = () => {
    setSavingFilter(true);
    savePrefs({ defaultFilter: filter })
      .catch(() => notify("Your default view could not be saved. Please try again.", "error"))
      .finally(() => setSavingFilter(false));
  };
  const filtered = countActiveFilters(filter) > 0;

  let content;
  if (searching) {
    const localShown = scope === "remote" ? [] : shown;
    const remoteShown = scope === "local" ? [] : search.serverOnly;
    const parts = [`${shown.length.toLocaleString()} on this computer`];
    if (fromServerCount > 0) parts.push(`${fromServerCount.toLocaleString()} found by LibrePhotos`);
    if (search.serverOnly.length > 0) parts.push(`${search.serverOnly.length.toLocaleString()} only on LibrePhotos`);
    if (search.serverBusy) parts.push(`asking ${host}…`);
    const openRemote = (hit: ServerHit) => {
      const server = serverUrl();
      const userId = signedInUser();
      const at = remoteShown.indexOf(hit);
      if (server === null || userId === null || at < 0) return;
      const remoteFiles = remoteShown.map(h => serverEntry(h, { server, userId }));
      onOpen({ title: `“${query.trim()}”`, files: [...localShown, ...remoteFiles], index: localShown.length + at });
    };
    const nothing = search.local !== null && shown.length === 0 && search.serverOnly.length === 0 && !search.serverBusy;
    content = (
      <>
        <PageHeader
          title={`“${query.trim()}”`}
          subtitle={search.local === null ? "Searching…" : parts.join(" · ")}
          loading={search.local === null || search.serverBusy}
          testId="library-title"
          actions={
            status.connected && (shown.length > 0 || search.serverOnly.length > 0) ? (
              <SegmentedControl<Scope>
                label="Where to show results from"
                value={scope}
                onChange={setScope}
                data={[
                  { value: "all", label: "All", count: shown.length + search.serverOnly.length },
                  { value: "local", label: "This computer", count: shown.length },
                  { value: "remote", label: "LibrePhotos", count: search.serverOnly.length },
                ]}
              />
            ) : undefined
          }
        />
        {search.serverError && (
          <div className="page-alert">
            <Alert tone="red" icon={IconAlertTriangle} title="LibrePhotos search failed">
              {search.serverError}
            </Alert>
          </div>
        )}
        {selectionBar}
        {nothing ? (
          <EmptyState
            icon={IconSearch}
            title="No results"
            description={`Nothing on this computer${status.connected ? ` or on ${host}` : ""} matches “${query.trim()}”. Search looks at names, folders, dates, cameras and lenses${status.connected ? ", and LibrePhotos at people, things and captions" : ""}.`}
            testId="library-no-results"
          >
            <Button variant="subtle" onClick={() => setQuery("")}>
              Clear search
            </Button>
          </EmptyState>
        ) : (
          <Grid
            files={localShown}
            showRemote={status.connected}
            onOpen={open}
            scrollKey={`${rootId}|${search.query}|${scope}`}
            scale={photoSize}
            remote={remoteShown}
            onOpenRemote={openRemote}
            sections={status.connected}
            selection={sel.grid}
          />
        )}
      </>
    );
  } else if (page === "folders") {
    content = (
      <FoldersPage
        roots={roots}
        progress={progress}
        onAdd={addFolder}
        onShow={r => go("photos", r.id)}
        onRemove={removeRoot}
        notify={notify}
      />
    );
  } else if (page === "albums" && account !== null) {
    content = <AlbumsView route={albumRoute} onRoute={setAlbumRoute} onOpen={onOpen} notify={notify} />;
  } else if (page === "server") {
    content = <ServerPanel status={status} onChanged={reloadStatus} />;
  } else if (page === "settings") {
    content = <SettingsPage notify={notify} />;
  } else if (onMemories) {
    const switcher = <ViewSwitcher title={PAGE_TITLE.memories} current="memories" onChange={setPhotosPage} />;
    content = (
      <>
        <PageHeader
          title={switcher}
          subtitle={memoryList.length > 0 ? `Photos you took on this day in earlier years · ${photos(memoryList.length)}` : "Photos you took on this day in earlier years"}
          loading={memories === null}
          testId="library-title"
        />
        {memories === null ? (
          <div className="page-loading">
            <Loader size={28} label="Loading memories" />
          </div>
        ) : memoryList.length === 0 ? (
          <ViewEmptyState page="memories" />
        ) : (
          <Grid
            files={memoryList}
            showRemote={status.connected}
            onOpen={index => onOpen({ title: PAGE_TITLE.memories, files: memoryList, index })}
            scrollKey="memories"
            scale={photoSize}
          />
        )}
      </>
    );
  } else {
    const list = files ?? [];
    content = (
      <>
        <PageHeader
          title={root ? folderName(root.path) : <ViewSwitcher title={PAGE_TITLE[view]} current={view} onChange={setPhotosPage} />}
          subtitle={
            list.length === 0
              ? filtered
                ? `Filtered: ${describeFilter(filter)}`
                : undefined
              : `${photos(list.length)}${isFlatView(view) ? "" : ` · ${days.toLocaleString()} ${days === 1 ? "day" : "days"}`}${filtered ? ` · Filtered: ${describeFilter(filter)}` : ""}`
          }
          loading={files === null}
          testId="library-title"
          actions={
            roots.length > 0 ? (
              <div className="page-toolbar">
                <SelectButton
                  selecting={sel.selection.selecting}
                  onToggle={() => sel.dispatch(sel.selection.selecting ? { type: "clear" } : { type: "enter" })}
                />
                <FilterButton
                  current={filter}
                  saved={prefs.defaultFilter}
                  onChange={setFilterOverride}
                  onReset={() => setFilterOverride(null)}
                  onSaveDefault={saveDefaultFilter}
                  saving={savingFilter}
                />
                {hasOrder(view) && (
                  <SortButton
                    order={prefs.order}
                    onChange={order => {
                      savePrefs({ order }).catch((err: unknown) => notify(`Couldn't change the order: ${errorText(err)}`, "error"));
                    }}
                  />
                )}
                <ViewOptionsButton photoSize={photoSize} onPhotoSize={changePhotoSize} />
                {root ? (
                  <Button variant="neutral" leftIcon={IconFolderOpen} onClick={() => revealInFolder(root.path).catch((err: unknown) => notify(`Couldn't show the folder: ${errorText(err)}`, "error"))}>
                    Show in {FILE_MANAGER}
                  </Button>
                ) : (
                  <Button variant="neutral" leftIcon={IconFolderPlus} onClick={addFolder}>
                    Add a folder
                  </Button>
                )}
              </div>
            ) : undefined
          }
        />
        {selectionBar}
        {roots.length === 0 && files !== null ? (
          <EmptyState
            icon={IconPhotoPlus}
            title="Your library is empty"
            description="Add the folders where your pictures are. They stay where they are, and the library keeps up with changes."
            testId="library-empty"
          >
            <Button variant="light" leftIcon={IconFolderPlus} onClick={addFolder}>
              Add a folder
            </Button>
            <Button variant="subtle" onClick={onOpenPicture}>
              Open a picture
            </Button>
          </EmptyState>
        ) : files !== null && list.length === 0 && filtered ? (
          <EmptyState
            icon={IconFilter}
            title="Nothing matches this filter"
            description="Change the filter to see more of your library."
            testId="library-filtered-empty"
          >
            <Button variant="subtle" onClick={() => setFilterOverride(NO_LIBRARY_FILTER)}>
              Show everything
            </Button>
          </EmptyState>
        ) : files !== null && list.length === 0 && view !== "all" ? (
          <ViewEmptyState page={view} />
        ) : files !== null && list.length === 0 ? (
          <EmptyState
            icon={indexing ? IconPhoto : IconFolder}
            primary={indexing}
            title={indexing ? "Looking for pictures…" : "No pictures here"}
            description={
              indexing
                ? "The library is reading your folders. Pictures show up here as they are found."
                : "This folder has no pictures or videos the viewer can show."
            }
          />
        ) : files === null ? (
          <div className="page-loading">
            <Loader size={28} label="Loading the library" />
          </div>
        ) : (
          <Grid
            files={list}
            showRemote={status.connected}
            onOpen={open}
            scrollKey={`${rootId}|${view}|${prefs.order}`}
            scale={photoSize}
            flat={isFlatView(view) || (hasOrder(view) && isSizeOrder(prefs.order))}
            selection={sel.grid}
            dayOf={view === "recent" ? addedDayKey : undefined}
            dayPrefix={view === "recent" ? "Added on " : undefined}
            header={
              showStrip && memories !== null && memories.length > 0 ? (
                <MemoriesStrip memories={memories} onPlay={playMemory} onSeeAll={() => setPhotosPage("memories")} />
              ) : undefined
            }
          />
        )}
      </>
    );
  }

  const c = status.counts;
  const backupPct = c.total > 0 ? (c.present / c.total) * 100 : 0;
  const BackupIcon = !status.connected ? IconCloudOff : status.uploads.length > 0 ? IconCloudUpload : IconCloudCheck;
  const onPhotos = !searching && page === "photos";

  return (
    <div className="library">
      <header className="lib-header">
        <div className="lib-brand">
          <Logo size={26} className="lib-logo" />
          <span className="lib-wordmark">LibrePhotos</span>
        </div>
        <div className="lib-header-main">
          <div className="lib-search">
            <IconSearch size={18} stroke={1.75} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={status.connected ? `Search this computer and ${host}` : "Search photos by name, folder, date, camera"}
              aria-label="Search the library"
              data-testid="library-search"
              spellCheck={false}
            />
            {query ? (
              <button type="button" className="lib-search-clear" aria-label="Clear search" onClick={() => setQuery("")}>
                <IconX size={16} stroke={1.75} />
              </button>
            ) : (
              <span className="lib-search-kbd" aria-hidden="true">
                <kbd className="kbd">{MOD_KEY}</kbd>
                <kbd className="kbd">F</kbd>
              </span>
            )}
          </div>
          <div className="lib-header-actions">
            {onBack && (
              <Button variant="neutral" leftIcon={IconArrowLeft} onClick={onBack}>
                Back to picture
              </Button>
            )}
            <IconButton icon={IconFolderOpen} label="Open a picture" onClick={onOpenPicture} />
            <IconButton
              icon={BackupIcon}
              label={status.connected ? `Backup to ${host}` : "Connect to LibrePhotos"}
              onClick={() => go("server")}
              pressed={page === "server" && !searching}
              tipEnd={!status.connected}
            />
            {status.connected && (
              <button
                type="button"
                className={`lib-avatar${page === "server" && !searching ? " current" : ""}`}
                aria-label={`Signed in to ${host} as ${status.username ?? ""}`}
                data-tip={`${status.username ?? ""} on ${host}`}
                data-tip-end=""
                onClick={() => go("server")}
              >
                <Avatar name={status.username ?? "?"} size={30} />
              </button>
            )}
          </div>
        </div>
      </header>

      <nav className="lib-navbar" aria-label="Library">
        <div className="lib-nav-links">
          <NavLink icon={IconPhoto} label="Photos" active={onPhotos && rootId === null} onClick={() => go("photos")} end={total > 0 ? total.toLocaleString() : undefined} />
          {account !== null && (
            <NavLink icon={IconAlbum} label="Albums" active={!searching && page === "albums"} onClick={() => go("albums")} />
          )}
          <NavLink icon={IconFolders} label="Folders" active={!searching && page === "folders"} onClick={() => go("folders")} />
          <NavLink icon={IconCloud} label="LibrePhotos" active={!searching && page === "server"} onClick={() => go("server")} />
          <NavLink icon={IconSettings} label="Settings" active={!searching && page === "settings"} onClick={() => go("settings")} />
          {roots.length > 0 && <div className="lib-nav-group">Folders</div>}
          {roots.map(r => (
            <NavLink
              key={r.id}
              icon={IconFolder}
              label={folderName(r.path)}
              title={r.path}
              active={onPhotos && rootId === r.id}
              end={r.fileCount.toLocaleString()}
              onClick={() => go("photos", r.id)}
            />
          ))}
          <NavLink icon={IconFolderPlus} label="Add a folder" dimmed onClick={addFolder} />
        </div>
        <div className="lib-nav-bottom">
          <button type="button" className="lib-storage" onClick={() => go("server")} data-testid="sidebar-backup">
            <span className="lib-storage-title">
              <IconCloud size={16} stroke={1.75} aria-hidden="true" /> Backup
            </span>
            {status.connected ? (
              <>
                <Progress value={backupPct} size={4} label={`Backed up to ${host}`} gray={!status.backup || status.paused} />
                <span className="lib-storage-text">
                  {c.total > 0 ? `${c.present.toLocaleString()} of ${c.total.toLocaleString()} on ${host}` : `Connected to ${host}`}
                </span>
              </>
            ) : (
              <span className="lib-storage-text">Not connected. Connect a LibrePhotos server to back up.</span>
            )}
          </button>
          {indexing && progress && (
            <div className="lib-footer-line" role="status" data-testid="library-progress">
              <Loader size={12} />
              {progress.walking
                ? `Looking for pictures… ${progress.files.toLocaleString()}`
                : `Reading ${progress.pending.toLocaleString()} of ${progress.files.toLocaleString()}`}
            </div>
          )}
        </div>
      </nav>

      <main className="lib-content">{content}</main>
      <BackupCard status={status} />
    </div>
  );
}
