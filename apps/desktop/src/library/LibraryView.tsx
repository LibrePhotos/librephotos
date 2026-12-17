import {
  IconAlbum,
  IconAlertTriangle,
  IconArrowLeft,
  IconCloud,
  IconCloudCheck,
  IconCloudOff,
  IconCloudUpload,
  IconCopy,
  IconFilter,
  IconFolder,
  IconFolderOpen,
  IconFolderPlus,
  IconFolders,
  IconMapPin,
  IconMapPinOff,
  IconPhoto,
  IconPhotoPlus,
  IconSearch,
  IconSettings,
  IconTrash,
  IconTrashX,
} from "@tabler/icons-react";
import type { LocalMapBounds, LocalPlaceFilter } from "@librephotos/local-db";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { t as translate, useT } from "../i18n";
import { openServerPage, prewarmThumbs, rememberFolder, revealInFolder } from "../ipc";
import { formatNumber } from "../lib/format";
import { errorText } from "../lib/infoCache";
import { Button, Loader } from "../ui/Button";
import { Alert, EmptyState, Progress } from "../ui/Display";
import { IconButton } from "../ui/IconButton";
import { Logo } from "../ui/Logo";
import { NavLink } from "../ui/NavLink";
import { PageHeader } from "../ui/PageHeader";
import { SegmentedControl } from "../ui/Toggles";
import { serverEntry, type ViewerSource } from "../viewer/source";
import { AlbumsView, type AlbumsRoute } from "../albums/AlbumsView";
import { useAccountKey } from "../albums/useServerPage";
import { serverUrl, signedInUser } from "../server/session";
import { AccountMenu } from "./AccountMenu";
import { addLibraryRoot, fileOf, libraryTrash, removeLibraryRoot, type LibraryFile, type Memory, type Root } from "./api";
import { BackupCard } from "./BackupCard";
import { FoldersPage, folderName } from "./FoldersPage";
import { Grid } from "./Grid";
import { dayKey } from "./dates";
import { FilterButton, SortButton, ViewOptionsButton } from "./GridToolbar";
import { useLibraryFiles, useLibraryProgress, useMemories, useRoots, useServerStatus, useViewPrefs } from "./hooks";
import { usePreferences } from "../db/preferences";
import { MemoriesStrip } from "./MemoriesStrip";
import { PAGE_TITLE, addedDayKey, hasOrder, isFlatView, isTrashView, memoryFiles, memoryTitle, type PhotosPage } from "./photosViews";
import { RecycleDialog } from "./RecycleDialog";
import { emptyTrash } from "../edits/localFlags";
import { LOCAL_TRASH_DAYS } from "@librephotos/local-db";
import type { Notify } from "../chrome/Overlays";
import { TRASH_KEY } from "../platform";
import { ViewEmptyState, ViewSwitcher } from "./ViewSwitcher";
import { isWithin } from "./indexer";
import { SelectButton, SelectionBar } from "./SelectionBar";
import { ExplorePage } from "./ExplorePage";
import { PlacesPage } from "./PlacesPage";
import { SearchBox } from "./SearchBox";
import { SearchMatchChips } from "./SearchMatchChips";
import {
  NO_SEARCH_FILTERS,
  addPerson,
  countSearchFilters,
  hasSearchFilters,
  placeTitle,
  mergeResults,
  sortHits,
  type SearchFilters,
  type SearchPerson,
  type SearchSort,
} from "./searchModel";
import { scopeCounts } from "./searchScopes";
import { isSearchActive, requestKey, type SearchRequest } from "./searchState";
import { openedLabel, type OpenedResult, type Suggestion } from "./searchSuggestions";
import { OpenedChip, SearchChips, SearchFilterButton, SearchSortButton } from "./SearchToolbar";
import type { ServerHit } from "./serverHit";
import { useLibrarySearch } from "./useLibrarySearch";
import { hostOf } from "./host";
import { ServerPanel } from "./ServerPanel";
import { useLogOut } from "./LogOut";
import { SettingsPage } from "./SettingsPage";
import { useLibrarySelection } from "./useLibrarySelection";
import { NO_LIBRARY_FILTER, countActiveFilters, describeFilter, isSizeOrder, sameFilter, type LibraryFilter } from "./viewOptions";
import "./Library.css";
import { SHOW_IN_FOLDER_KEY } from "../platform";
import { stackFiles } from "../organize/data";
import { DuplicatesPage } from "../organize/DuplicatesPage";
import { spliceStack } from "../organize/stackLayout";

const PREWARM_DELAY_MS = 2500;
const addedOnText = (date: string): string => translate("library.addedOn", { date });
const SIZE_SAVE_PAUSE_MS = 500;
const STRIP_MEMORY_ITEMS = 30;
const PAGE_MEMORY_ITEMS = 200;

export type LibraryViewProps = {
  onOpen(source: ViewerSource): void;
  onOpenPicture(): void;
  onBack: (() => void) | null;
  notify: Notify;
};

export async function pickFolder(): Promise<string | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ directory: true, multiple: false, title: translate("library.pickFolderTitle") });
  if (typeof picked !== "string") return null;
  await rememberFolder(picked).catch(() => false);
  return picked;
}

type Page = "photos" | "albums" | "places" | "duplicates" | "folders" | "server" | "settings";

type Place = { page: Page; rootId: string | null; albums: AlbumsRoute; account: string | null };

const HUB: AlbumsRoute = { view: "hub" };
let lastPlace: Place = { page: "photos", rootId: null, albums: HUB, account: null };
const localRoute = (route: AlbumsRoute): AlbumsRoute => (route.view === "list" || route.view === "detail" ? HUB : route);
type Scope = "all" | "local" | "remote";


export function LibraryView({ onOpen, onOpenPicture, onBack, notify }: LibraryViewProps) {
  const t = useT();
  const account = useAccountKey();
  const remembered = lastPlace.account === account ? lastPlace : { ...lastPlace, albums: localRoute(lastPlace.albums) };
  const [page, setPage] = useState<Page>(remembered.page);
  const [photosPage, setPhotosPage] = useState<PhotosPage>("all");
  const [rootId, setRootId] = useState<string | null>(remembered.rootId);
  const [albumRoute, setAlbumRoute] = useState<AlbumsRoute>(remembered.albums);
  const [albumAccount, setAlbumAccount] = useState(account);
  if (albumAccount !== account) {
    setAlbumAccount(account);
    setAlbumRoute(localRoute);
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
  const logOut = useLogOut(status, reloadStatus);
  const [searchFilters, setSearchFilters] = useState<SearchFilters>(NO_SEARCH_FILTERS);
  const [searchSort, setSearchSort] = useState<SearchSort>("relevance");
  const [opened, setOpened] = useState<OpenedResult | null>(null);
  const [exploring, setExploring] = useState(false);
  const [emptying, setEmptying] = useState<{ files: LibraryFile[]; paths: string[] } | null>(null);
  const ranked = query.trim() !== "";
  const effectiveSort: SearchSort = !ranked && searchSort === "relevance" ? "newest" : searchSort;
  const request: SearchRequest = { words: query, filters: searchFilters, sort: effectiveSort, opened, account };
  const search = useLibrarySearch(request);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOpened(null);
    setSearchFilters(f => (f.people ? { ...f, people: undefined } : f));
  }, [account]);

  useEffect(() => {
    if (rootId !== null && roots.length > 0 && !roots.some(r => r.id === rootId)) setRootId(null);
  }, [roots, rootId]);

  const searchActive = isSearchActive(request);
  const searching = searchActive || exploring;
  const rootPath = rootId === null ? null : (roots.find(r => r.id === rootId)?.path ?? null);
  const shown = useMemo(() => {
    if (!searchActive) return files ?? [];
    const inRoot = (f: LibraryFile) => rootPath === null || isWithin(f.path, rootPath);
    return mergeResults(search.local ?? [], search.fromServer, effectiveSort, inRoot);
  }, [searchActive, files, search.local, search.fromServer, rootPath, effectiveSort]);
  const remoteSorted = useMemo(() => sortHits(search.serverOnly, effectiveSort), [search.serverOnly, effectiveSort]);

  const clearSearch = useCallback(() => {
    setQuery("");
    setSearchFilters(NO_SEARCH_FILTERS);
    setOpened(null);
    setExploring(false);
  }, []);
  const typeQuery = useCallback((next: string) => {
    setQuery(next);
    setOpened(null);
    if (next.trim() !== "") setExploring(false);
  }, []);
  const searchFor = (words: string) => {
    setQuery(words);
    setOpened(null);
    setExploring(false);
  };
  const showPlace = (place: LocalPlaceFilter) => {
    setQuery("");
    setOpened(null);
    setExploring(false);
    setSearchFilters(f => ({ ...f, place, people: undefined }));
  };
  const showArea = (area: LocalMapBounds) => {
    setQuery("");
    setOpened(null);
    setExploring(false);
    setSearchFilters(f => ({ ...f, area, people: undefined }));
  };
  const showThing = (thing: string) => {
    setQuery("");
    setOpened(null);
    setExploring(false);
    setSearchFilters(f => ({ ...f, thing, people: undefined }));
  };
  const showPerson = (person: SearchPerson) => {
    setQuery("");
    setOpened(null);
    setExploring(false);
    setSearchFilters(f => addPerson({ ...f, folder: undefined }, person));
  };
  const showOpened = (next: OpenedResult) => {
    setQuery("");
    setSearchFilters(NO_SEARCH_FILTERS);
    setExploring(false);
    setOpened(next);
  };
  const pickSuggestion = (item: Suggestion) => {
    switch (item.kind) {
      case "search":
        searchRef.current?.blur();
        return;
      case "explore":
        clearSearch();
        setExploring(true);
        searchRef.current?.blur();
        return;
      case "example":
      case "keyword":
        searchFor(item.words);
        return;
      case "folder":
        setQuery("");
        setOpened(null);
        setExploring(false);
        setSearchFilters(f => ({ ...f, folder: item.folder, people: undefined }));
        return;
      case "person":
        showPerson(item.person);
        return;
      case "opened":
        showOpened(item.opened);
        return;
      case "camera":
        setQuery("");
        setOpened(null);
        setExploring(false);
        setSearchFilters(f => ({ ...f, camera: item.camera }));
        return;
      case "place":
        showPlace(item.place);
        return;
      case "thing":
        showThing(item.thing);
        return;
      case "file": {
        const file = fileOf(item.row);
        onOpen({ title: file.name, files: [file], index: 0 });
        return;
      }
    }
  };

  useEffect(() => {
    if (searching || shown.length < 2) return;
    const timer = window.setTimeout(() => {
      prewarmThumbs(shown.map(f => f.path)).catch(() => undefined);
    }, PREWARM_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [shown, searching]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (e.key === "Escape" && document.activeElement === searchRef.current) {
        clearSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clearSearch]);

  useEffect(() => {
    if (!searching) setScope("all");
  }, [searching]);

  const addFolder = useCallback(() => {
    pickFolder()
      .then(async path => {
        if (!path) return;
        const root = await addLibraryRoot(path);
        reloadRoots();
        notify(t("viewer.addedToLibrary", { path: folderName(root.path) }));
      })
      .catch((err: unknown) => notify(t("viewer.addToLibraryFailed", { error: errorText(err) }), "error"));
  }, [notify, reloadRoots, t]);

  const removeRoot = useCallback(
    (root: Root) => {
      removeLibraryRoot(root.id).then(
        () => {
          reloadRoots();
          notify(t("library.removed", { name: folderName(root.path) }));
        },
        (err: unknown) => notify(t("library.removeFailed", { error: errorText(err) }), "error"),
      );
    },
    [notify, reloadRoots, t],
  );

  const searchTitle = opened
    ? opened.title
    : query.trim() !== ""
      ? t("library.quoted", { query: query.trim() })
      : searchFilters.place && countSearchFilters(searchFilters) === 1
        ? placeTitle(searchFilters.place)
        : searchFilters.area && countSearchFilters(searchFilters) === 1
          ? t("map.inArea")
          : t("searchfilter.filteredtitle");
  const open = useCallback(
    (index: number) => {
      const title = searchActive ? searchTitle : view === "all" ? t("topmenu.library") : t(PAGE_TITLE[view]);
      const file = shown[index];
      if (!file?.stack) {
        onOpen({ title, files: shown, index });
        return;
      }
      stackFiles(file.id).then(
        members => onOpen({ title, ...spliceStack(shown, index, members) }),
        () => onOpen({ title, files: shown, index }),
      );
    },
    [onOpen, shown, searchActive, searchTitle, view],
  );
  const gridFiles = useMemo(() => (searching ? shown : (files ?? [])), [searching, shown, files]);
  const sel = useLibrarySelection(gridFiles, (searching && scope !== "remote") || (page === "photos" && !onMemories), `${page}|${photosPage}|${rootId}|${searching}`, notify);
  const selectionBar = (sel.selection.selecting || sel.job !== null) && (
    <SelectionBar sel={sel} total={gridFiles.length} connected={status.connected} notify={notify} inTrash={!searching && isTrashView(view)} />
  );
  const playMemory = useCallback((memory: Memory) => onOpen({ title: memoryTitle(memory), files: memory.files, index: 0 }), [onOpen]);

  const go = (next: Page, root: string | null = null, photos: PhotosPage = "all") => {
    setPage(next);
    setRootId(root);
    setPhotosPage(photos);
    clearSearch();
    if (next === "albums") setAlbumRoute(HUB);
  };

  const root = rootId === null ? null : (roots.find(r => r.id === rootId) ?? null);
  const fromServerCount = searchActive ? search.fromServer.filter(f => !(search.local ?? []).some(l => l.path === f.path)).length : 0;
  const indexing =
    progress !== null && (progress.walking || progress.pending > 0 || progress.places > 0 || progress.events > 0 || progress.smart > 0 || progress.text > 0);
  const host = hostOf(status.url);
  const total = roots.reduce((n, r) => n + r.timelineCount, 0);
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
      savePrefs({ photoSize: value }).catch((err: unknown) => notify(t("library.sizeSaveFailed", { error: errorText(err) }), "error"));
    }, SIZE_SAVE_PAUSE_MS);
  };
  const saveDefaultFilter = () => {
    setSavingFilter(true);
    savePrefs({ defaultFilter: filter })
      .catch(() => notify(t("timelinefilter.savefailed"), "error"))
      .finally(() => setSavingFilter(false));
  };
  const filtered = countActiveFilters(filter) > 0;

  let content;
  if (exploring && !searchActive) {
    content = <ExplorePage account={account} onPerson={showPerson} onOpenResult={showOpened} onPlace={showPlace} onThing={showThing} />;
  } else if (searchActive) {
    const localShown = scope === "remote" ? [] : shown;
    const remoteShown = scope === "local" ? [] : remoteSorted;
    const scopes = scopeCounts(shown.length, search.serverOnly.length, search.serverBusy);
    const parts = [t("library.onComputer", { count: shown.length })];
    if (fromServerCount > 0) parts.push(t("library.foundByServer", { count: fromServerCount }));
    if (search.serverOnly.length > 0) parts.push(t("library.onlyOnServer", { count: search.serverOnly.length }));
    if (search.serverBusy) parts.push(t("library.asking", { host }));
    const openRemote = (hit: ServerHit) => {
      const server = serverUrl();
      const userId = signedInUser();
      const at = remoteShown.indexOf(hit);
      if (server === null || userId === null || at < 0) return;
      const remoteFiles = remoteShown.map(h => serverEntry(h, { server, userId }));
      onOpen({ title: searchTitle, files: [...localShown, ...remoteFiles], index: localShown.length + at });
    };
    const filtered = hasSearchFilters(searchFilters);
    const nothing = search.local !== null && shown.length === 0 && search.serverOnly.length === 0 && !search.serverBusy && !search.localBusy;
    const words = query.trim();
    content = (
      <>
        <PageHeader
          title={searchTitle}
          subtitle={search.local === null ? t("library.searching") : parts.join(" · ")}
          loading={search.local === null || search.localBusy || search.serverBusy}
          testId="library-title"
          actions={
            <div className="page-toolbar">
              {status.connected && (shown.length > 0 || search.serverOnly.length > 0) && (
                <SegmentedControl<Scope>
                  label={t("library.scope")}
                  value={scope}
                  onChange={setScope}
                  data={[
                    { value: "all", label: t("gridToolbar.all"), count: scopes.all },
                    { value: "local", label: t("library.thisComputer"), count: scopes.local },
                    { value: "remote", label: t("productName"), count: scopes.remote },
                  ]}
                />
              )}
              {opened === null && <SearchFilterButton filters={searchFilters} onChange={setSearchFilters} connected={status.connected} account={account} />}
              <SearchSortButton sort={effectiveSort} onChange={setSearchSort} ranked={ranked} />
            </div>
          }
        />
        {opened === null ? <SearchChips filters={searchFilters} onChange={setSearchFilters} /> : <OpenedChip label={openedLabel(opened)} onClose={clearSearch} />}
        {opened === null && <SearchMatchChips words={query} account={account} onPerson={showPerson} onOpenResult={showOpened} />}
        {search.serverRejection !== null ? (
          <div className="page-alert">
            <Alert tone="red" icon={IconAlertTriangle} title={t("searchfilter.rejected.title")}>
              {t("searchfilter.rejected.description", { message: search.serverRejection })}
              <Button variant="subtle" onClick={() => setSearchFilters(NO_SEARCH_FILTERS)}>
                {t("searchfilter.empty.action")}
              </Button>
            </Alert>
          </div>
        ) : search.serverError && (
          <div className="page-alert">
            <Alert tone="red" icon={IconAlertTriangle} title={t("library.serverSearchFailed")}>
              {search.serverError}
            </Alert>
          </div>
        )}
        {selectionBar}
        {nothing ? (
          filtered ? (
            <EmptyState icon={IconFilter} title={t("searchfilter.empty.title")} description={t("searchfilter.empty.description")} testId="library-no-results">
              <Button variant="subtle" onClick={() => setSearchFilters(NO_SEARCH_FILTERS)}>
                {t("searchfilter.empty.action")}
              </Button>
            </EmptyState>
          ) : (
            <EmptyState
              icon={IconSearch}
              title={t("library.noResults")}
              description={
                words === ""
                  ? t("library.nothingIn", { title: searchTitle })
                  : status.connected
                    ? t("library.noMatchConnected", { host, words })
                    : t("library.noMatchLocal", { words })
              }
              testId="library-no-results"
            >
              <Button variant="subtle" onClick={clearSearch}>
                {t("search.clear")}
              </Button>
            </EmptyState>
          )
        ) : (
          <Grid
            files={localShown}
            showRemote={status.connected}
            onOpen={open}
            scrollKey={`${rootId}|${requestKey(request)}|${scope}`}
            scale={photoSize}
            remote={remoteShown}
            onOpenRemote={openRemote}
            sections={status.connected}
            selection={sel.grid}
            flat={effectiveSort === "relevance"}
          />
        )}
      </>
    );
  } else if (page === "duplicates") {
    content = <DuplicatesPage notify={notify} />;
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
  } else if (page === "places") {
    content = (
      <PlacesPage
        onOpen={(title, list, index) => onOpen({ title, files: list, index })}
        onArea={showArea}
        onPlace={showPlace}
        notify={notify}
      />
    );
  } else if (page === "albums") {
    content = <AlbumsView route={albumRoute} connected={account !== null} onRoute={setAlbumRoute} onOpen={onOpen} onThing={showThing} notify={notify} />;
  } else if (page === "server") {
    content = <ServerPanel status={status} onChanged={reloadStatus} />;
  } else if (page === "settings") {
    content = <SettingsPage notify={notify} />;
  } else if (onMemories) {
    const switcher = <ViewSwitcher title={t(PAGE_TITLE.memories)} current="memories" onChange={setPhotosPage} />;
    content = (
      <>
        <PageHeader
          title={switcher}
          subtitle={memoryList.length > 0 ? `${t("memories.subtitle")} · ${t("count.photos", { count: memoryList.length })}` : t("memories.subtitle")}
          loading={memories === null}
          testId="library-title"
        />
        {memories === null ? (
          <div className="page-loading">
            <Loader size={28} label={t("library.loadingMemories")} />
          </div>
        ) : memoryList.length === 0 ? (
          <ViewEmptyState page="memories" />
        ) : (
          <Grid
            files={memoryList}
            showRemote={status.connected}
            onOpen={index => onOpen({ title: t(PAGE_TITLE.memories), files: memoryList, index })}
            scrollKey="memories"
            scale={photoSize}
          />
        )}
      </>
    );
  } else {
    const list = files ?? [];
    const inTrash = root === null && isTrashView(view);
    const askToEmpty = () => {
      libraryTrash().then(
        files => setEmptying({ files, paths: files.map(f => f.path) }),
        (err: unknown) => notify(t("viewer.trashFailed", { error: errorText(err) }), "error"),
      );
    };
    const emptyAll = () => {
      const chosen = emptying?.files ?? [];
      setEmptying(null);
      sel.run(
        {
          progress: t("trash.emptying"),
          done: r => t("selection.trashed", { count: r.done.length, trash: t(TRASH_KEY) }),
          failed: r => t("selection.trashFailed", { problems: r.failed.length + r.partial.length, count: r.total, trash: t(TRASH_KEY) }),
        },
        chosen,
        options => emptyTrash(chosen, options),
      );
    };
    content = (
      <>
        <PageHeader
          title={root ? folderName(root.path) : inTrash ? t(PAGE_TITLE.trash) : <ViewSwitcher title={t(PAGE_TITLE[view])} current={view} onChange={setPhotosPage} />}
          subtitle={
            list.length === 0
              ? filtered
                ? t("timelinefilter.filtered", { summary: describeFilter(filter) })
                : undefined
              : [
                  t("count.photos", { count: list.length }),
                  ...(isFlatView(view) ? [] : [t("duration.days", { count: days })]),
                  ...(filtered ? [t("timelinefilter.filtered", { summary: describeFilter(filter) })] : []),
                  ...(inTrash ? [t("trashView.retention", { count: LOCAL_TRASH_DAYS, trash: t(TRASH_KEY) })] : []),
                ].join(" · ")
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
                      savePrefs({ order }).catch((err: unknown) => notify(t("library.orderFailed", { error: errorText(err) }), "error"));
                    }}
                  />
                )}
                <ViewOptionsButton photoSize={photoSize} onPhotoSize={changePhotoSize} />
                {inTrash ? (
                  <Button
                    variant="danger"
                    leftIcon={IconTrashX}
                    disabled={list.length === 0 || sel.job !== null}
                    onClick={askToEmpty}
                    data-testid="empty-trash"
                  >
                    {t("trash.emptyTrash")}
                  </Button>
                ) : root ? (
                  <Button
                    variant="neutral"
                    leftIcon={IconFolderOpen}
                    onClick={() => revealInFolder(root.path).catch((err: unknown) => notify(t("viewer.revealFailed", { error: errorText(err) }), "error"))}
                  >
                    {t(SHOW_IN_FOLDER_KEY)}
                  </Button>
                ) : (
                  <Button variant="neutral" leftIcon={IconFolderPlus} onClick={addFolder}>
                    {t("foldersPage.add")}
                  </Button>
                )}
              </div>
            ) : undefined
          }
        />
        {selectionBar}
        {emptying && (
          <RecycleDialog
            paths={emptying.paths}
            title={t("trash.emptyConfirmTitle")}
            confirmLabel={t("trash.emptyTrash")}
            onConfirm={emptyAll}
            onClose={() => setEmptying(null)}
          />
        )}
        {roots.length === 0 && files !== null ? (
          <EmptyState
            icon={IconPhotoPlus}
            title={t("library.emptyTitle")}
            description={t("library.emptyDescription")}
            testId="library-empty"
          >
            <Button variant="light" leftIcon={IconFolderPlus} onClick={addFolder}>
              {t("foldersPage.add")}
            </Button>
            <Button variant="subtle" onClick={onOpenPicture}>
              {t("platform.openPicture")}
            </Button>
          </EmptyState>
        ) : files !== null && list.length === 0 && filtered ? (
          <EmptyState
            icon={IconFilter}
            title={t("timelinefilter.empty.title")}
            description={t("timelinefilter.empty.description")}
            testId="library-filtered-empty"
          >
            <Button variant="subtle" onClick={() => setFilterOverride(NO_LIBRARY_FILTER)}>
              {t("timelinefilter.empty.action")}
            </Button>
          </EmptyState>
        ) : files !== null && list.length === 0 && view !== "all" ? (
          <ViewEmptyState page={view} />
        ) : files !== null && list.length === 0 ? (
          <EmptyState
            icon={indexing ? IconPhoto : IconFolder}
            primary={indexing}
            title={indexing ? t("foldersPage.looking") : t("library.noPictures")}
            description={indexing ? t("library.indexingHint") : t("library.noMediaHint")}
          />
        ) : files === null ? (
          <div className="page-loading">
            <Loader size={28} label={t("library.loading")} />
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
            dayText={view === "recent" ? addedOnText : undefined}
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
          <span className="lib-wordmark">{t("productName")}</span>
        </div>
        <div className="lib-header-main">
          <SearchBox
            inputRef={searchRef}
            query={query}
            onQuery={typeQuery}
            placeholder={status.connected ? t("library.searchConnected", { host }) : t("library.searchLocal")}
            account={account}
            onPick={pickSuggestion}
          />
          <div className="lib-header-actions">
            {onBack && (
              <Button variant="neutral" leftIcon={IconArrowLeft} onClick={onBack}>
                {t("library.backToPicture")}
              </Button>
            )}
            <IconButton icon={IconFolderOpen} label={t("platform.openPicture")} onClick={onOpenPicture} />
            <IconButton
              icon={BackupIcon}
              label={status.connected ? t("library.backupTo", { host }) : t("server.connectLabel")}
              onClick={() => go("server")}
              pressed={page === "server" && !searching}
              tipEnd={!status.connected}
            />
            {status.connected && (
              <AccountMenu
                host={host}
                username={status.username ?? ""}
                current={page === "server" && !searching}
                onBackup={() => go("server")}
                onManage={() => openServerPage("/profile").catch((err: unknown) => notify(t("viewer.openWebFailed", { error: errorText(err) }), "error"))}
                onLogOut={logOut.request}
              />
            )}
            {logOut.dialog}
          </div>
        </div>
      </header>

      <nav className="lib-navbar" aria-label={t("topmenu.library")}>
        <div className="lib-nav-links">
          <NavLink icon={IconPhoto} label={t("sidemenu.photos")} active={onPhotos && rootId === null && photosPage !== "trash"} onClick={() => go("photos")} end={total > 0 ? formatNumber(total) : undefined} />
          <NavLink icon={IconAlbum} label={t("sidemenu.albums")} active={!searching && page === "albums"} onClick={() => go("albums")} />
          <NavLink icon={IconMapPin} label={t("sidemenu.places")} active={!searching && page === "places"} onClick={() => go("places")} />
          <NavLink icon={IconCopy} label={t("duplicates.title")} active={!searching && page === "duplicates"} onClick={() => go("duplicates")} />
          <NavLink icon={IconFolders} label={t("folders")} active={!searching && page === "folders"} onClick={() => go("folders")} />
          <NavLink icon={IconTrash} label={t("photos.deleted")} active={onPhotos && rootId === null && photosPage === "trash"} onClick={() => go("photos", null, "trash")} />
          <NavLink icon={IconCloud} label={t("productName")} active={!searching && page === "server"} onClick={() => go("server")} />
          <NavLink icon={IconSettings} label={t("settings.header")} active={!searching && page === "settings"} onClick={() => go("settings")} />
          {roots.length > 0 && <div className="lib-nav-group">{t("folders")}</div>}
          {roots.map(r => (
            <NavLink
              key={r.id}
              icon={IconFolder}
              label={folderName(r.path)}
              title={r.path}
              active={onPhotos && rootId === r.id}
              end={formatNumber(r.shownCount)}
              onClick={() => go("photos", r.id)}
            />
          ))}
          <NavLink icon={IconFolderPlus} label={t("foldersPage.add")} dimmed onClick={addFolder} />
        </div>
        <div className="lib-nav-bottom">
          <button type="button" className="lib-storage" onClick={() => go("server")} data-testid="sidebar-backup">
            <span className="lib-storage-title">
              <IconCloud size={16} stroke={1.75} aria-hidden="true" /> {t("backup.title")}
            </span>
            {status.connected ? (
              <>
                <Progress value={backupPct} size={4} label={t("library.backedUpTo", { host })} gray={!status.backup || status.paused} />
                <span className="lib-storage-text">
                  {c.total > 0 ? t("server.presentOf", { present: c.present, count: c.total, host }) : t("server.connectedTo", { host })}
                </span>
              </>
            ) : (
              <span className="lib-storage-text">{t("library.notConnected")}</span>
            )}
          </button>
          {indexing && progress && (
            <div className="lib-footer-line" role="status" data-testid="library-progress">
              <Loader size={12} />
              {progress.walking
                ? t("library.lookingCount", { count: progress.files })
                : progress.pending > 0
                  ? t("library.readingOf", { pending: progress.pending, count: progress.files })
                  : progress.places > 0
                    ? t("library.namingPlaces", { count: progress.places })
                    : progress.events > 0
                      ? t("library.groupingEvents")
                      : progress.smart > 0
                        ? t("smartSearch.analyzing", { count: progress.smart })
                        : t("pictureText.analyzing", { count: progress.text })}
            </div>
          )}
          {!indexing && progress?.placesFailed && (
            <div className="lib-footer-line" role="status" data-testid="places-failed">
              <IconMapPinOff size={12} aria-hidden="true" />
              {t("library.placesFailed")}
            </div>
          )}
        </div>
      </nav>

      <main className="lib-content">{content}</main>
      <BackupCard status={status} />
    </div>
  );
}
