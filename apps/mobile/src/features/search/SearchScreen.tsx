import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  ApiError,
  mediaHeaders,
  searchPhotosQueryOptions,
  squareThumbnailUrl,
  useApiClient,
  useUserSelfDetailsQuery,
  type SearchFilters,
  type SearchSort,
} from "@librephotos/api-client";
import { Image } from "expo-image";
import { EmptyState } from "@/components/EmptyState";
import { GridSkeleton } from "@/components/GridSkeleton";
import { ExploreSection, type ExploreItem } from "@/components/ExploreSection";
import { Icon, type IconName } from "@/components/Icon";
import { SearchField } from "@/components/SearchField";
import { AccountButton } from "@/features/account/AccountButton";
import { MirrorGrid } from "@/components/MirrorGrid";
import { useDb, useReactiveQuery } from "@/db/provider";
import { pigPhotoToItem } from "@/lib/pigPhoto";
import {
  clearRecentSearches,
  getRecentSearches,
  NO_OFFLINE_RESULTS,
  offlineSearch,
  firstCoverHash,
  people as mirrorPeople,
  placeAlbumsList,
  pushRecentSearch,
  tagAlbumsList,
  thingAlbumsList,
  type PersonRow,
  type OfflineSearchResult,
  type SearchAlbumHit,
  type SearchPersonHit,
} from "@librephotos/local-db";
import { useAccessToken } from "@/hooks/use-access-token";
import { useDebounced } from "@/hooks/use-debounced";
import { useAuthStore } from "@/stores/auth";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { useTheme, type ThemeColors } from "@/theme";
import { libraryHref } from "@/features/photos/libraryViews";
import { useTagCovers, withFallbackCovers } from "@/features/albums/tagCovers";
import { photoRoute } from "@/features/viewer/route";
import { useGridSelection } from "@/features/selection/useGridSelection";
import type { GridItem } from "@/components/MirrorGrid";
import { SearchFilterBar, SearchSortSheet } from "./SearchFilterBar";
import { SearchFilterSheet } from "./SearchFilterSheet";
import {
  availableSorts,
  effectiveSort,
  hasFilters,
  isRanked,
  offlineFilterGaps,
  offlineSearchOptions,
  offlineSort,
  withoutSimilar,
} from "./searchFilter";
import { useSearchPreparation, type PendingSearch } from "./useSearchPreparation";

/** A route param as one string: the first of a repeated param, "" when absent. */
function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

function searchRejection(error: Error | null): string | undefined {
  if (!(error instanceof ApiError) || error.status !== 400) return undefined;
  return (error.serverMessage ?? "").trim().replace(/\.$/, "");
}

function retryUnlessRejected(queryClient: QueryClient) {
  const fallback = queryClient.getDefaultOptions().queries?.retry;
  return (failureCount: number, error: Error): boolean => {
    if (searchRejection(error) !== undefined) return false;
    if (typeof fallback === "function") return fallback(failureCount, error);
    if (typeof fallback === "number") return failureCount < fallback;
    return fallback ?? failureCount < 3;
  };
}

const ALBUM_HREF: Record<SearchAlbumHit["kind"], (id: number) => Href> = {
  user: id => `/albums/user/${id}`,
  auto: id => `/albums/events/${id}`,
  thing: id => `/albums/things/${id}`,
  place: id => `/albums/places/${id}`,
  tag: id => `/albums/tags/${id}`,
};

/** Split the flat offline album hits into the frontend's result groups. */
function groupAlbumHits(albums: SearchAlbumHit[]) {
  return {
    albums: albums.filter(a => a.kind === "user" || a.kind === "auto"),
    places: albums.filter(a => a.kind === "place"),
    things: albums.filter(a => a.kind === "thing"),
    tags: albums.filter(a => a.kind === "tag"),
  };
}

/**
 * Search.
 *
 * Semantic/text photo search is server-side (online only); people, albums,
 * places, things and tags always come from the SQLite mirror, so those groups
 * answer instantly and keep working offline. When the device is offline the
 * photo results fall back to a local SQL match over the mirror and the whole
 * result set is clearly labelled "offline results" — never silently degraded.
 *
 * Layout mirrors the web frontend's grouping (people / albums / places /
 * things / tags, then photos). The non-photo groups live in a height-capped
 * scroller above the photo grid so the two never nest virtualized lists.
 */
export function SearchScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  const db = useDb();
  const isOnline = useOnlineStatus();

  // `?q=` from links elsewhere in the app (the viewer's scene tags and people).
  // The first value seeds the field and, as the debounce's initial value,
  // searches at once; a later navigation with a different `q` replaces it.
  const params = useLocalSearchParams<{ q?: string | string[]; similar_to?: string | string[] }>();
  const q = firstParam(params.q);
  const similarTo = firstParam(params.similar_to);
  const [text, setText] = useState(q);
  const debounced = useDebounced(text.trim(), 300);
  const query = text.trim() === "" ? "" : debounced;
  const [filters, setFilters] = useState<SearchFilters>(() => (similarTo ? { similar_to: similarTo } : {}));
  const [chosenSort, setChosenSort] = useState<SearchSort | undefined>(undefined);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);

  // Adjust state while rendering (not in an effect) so the new term shows up
  // in the same frame as the navigation that carried it.
  const [routeQ, setRouteQ] = useState(q);
  if (q !== routeQ) {
    setRouteQ(q);
    if (q) {
      setText(q);
      setFilters(withoutSimilar);
    }
  }
  const [routeSimilar, setRouteSimilar] = useState(similarTo);
  if (similarTo !== routeSimilar) {
    setRouteSimilar(similarTo);
    if (similarTo) {
      setText("");
      setFilters({ similar_to: similarTo });
    }
  }

  const { data: recent } = useReactiveQuery(["recent-searches"], (d) => getRecentSearches(d), [] as string[], { tables: ["app_meta"] });
  const userId = useAuthStore((s) => s.userId);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  const semantic = (user.data?.semantic_search_topk ?? 0) > 0;
  const userKnown = userId == null || user.data !== undefined || user.isError;
  const filtered = hasFilters(filters);
  const searching = query.length > 0 || filtered;
  const ranked = isRanked(semantic, query, filters);
  const sort = effectiveSort(chosenSort, ranked);
  const shownSort = isOnline ? sort : offlineSort(sort);
  const offlineOptions = offlineSearchOptions(filters, sort);
  const { data: offline, loading: offlineLoading } = useReactiveQuery(
    ["offline-search", query, offlineOptions],
    (d) => offlineSearch(d, query, offlineOptions),
    NO_OFFLINE_RESULTS,
    { keepPrevious: true }
  );
  const client = useApiClient();
  const queryClient = useQueryClient();
  const serverFilters = userKnown ? filters : {};
  const server = useQuery({
    ...searchPhotosQueryOptions(
      client,
      userKnown ? query : "",
      semantic || serverFilters.similar_to !== undefined,
      serverFilters,
      sort,
      i18n.language
    ),
    retry: retryUnlessRejected(queryClient),
  });
  const rejection = searchRejection(server.error);
  const { data: persons } = useReactiveQuery(["people"], (d) => mirrorPeople(d), [] as PersonRow[], { tables: ["person"] });
  const suggestions = useSearchSuggestions(persons);
  const refetchServer = server.refetch;
  const pending = useSearchPreparation(isOnline && searching, refetchServer);
  const selection = useGridSelection();
  const selectionScope = JSON.stringify([query, filters, sort, isOnline]);
  const [scope, setScope] = useState(selectionScope);
  if (scope !== selectionScope) {
    setScope(selectionScope);
    if (selection.active) selection.clear();
  }

  useEffect(() => {
    if (similarTo) router.setParams({ similar_to: undefined });
  }, [similarTo, router]);

  // Remember a term once it yields something (either surface).
  useEffect(() => {
    if (!query || offlineLoading) return;
    const hasServer = isOnline && (server.data?.photosFlat.length ?? 0) > 0;
    const hasOffline = offline.photos.length + offline.people.length + offline.albums.length > 0;
    if (hasServer || hasOffline) void pushRecentSearch(db, query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, server.data, isOnline, offlineLoading]);

  const serverItems = useMemo(() => (server.data?.photosFlat ?? []).map(pigPhotoToItem), [server.data]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      {/* No title: the search field is the header, with the avatar beside it. */}
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: 6, paddingBottom: 10, gap: 8 }}>
        <View style={{ flex: 1 }}>
          <SearchField
            value={text}
            onChangeText={setText}
            onSubmit={async () => query && await pushRecentSearch(db, query)}
            placeholder={t("search.placeholder")}
            clearAccessibilityLabel={t("search.clearField")}
          />
        </View>
        <AccountButton />
      </View>

      {searching ? (
        <SearchFilterBar
          filters={filters}
          people={persons}
          locale={i18n.language}
          sort={shownSort}
          showSort={searching}
          onOpenFilters={() => setFilterOpen(true)}
          onOpenSort={() => setSortOpen(true)}
          onChange={setFilters}
        />
      ) : null}

      {!searching ? (
        <SearchIntro
          recent={recent}
          people={persons}
          onPick={setText}
          onClear={async () => await clearRecentSearches(db)}
          onOpenFilters={() => setFilterOpen(true)}
        />
      ) : isOnline ? (
        <OnlineResults
          query={query}
          filters={filters}
          offline={offline}
          items={serverItems}
          total={server.data?.count ?? serverItems.length}
          isLoading={server.isLoading}
          isError={server.isError}
          onRetry={() => void server.refetch()}
          rejection={rejection}
          onClearFilters={() => setFilters({})}
          pending={pending}
          selection={selection}
          suggestions={suggestions.filter((term) => term.toLowerCase() !== query.toLowerCase())}
          onPick={setText}
        />
      ) : query.length > 0 ? (
        <OfflineResults
          query={query}
          offline={offline}
          filters={filters}
          suggestions={suggestions.filter((term) => term.toLowerCase() !== query.toLowerCase())}
          onPick={setText}
        />
      ) : (
        <View testID="search-filters-offline" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 6 }}>
          <Icon name="offline" size={32} color={theme.muted} />
          <Text style={{ color: theme.text, fontWeight: "600" }}>{t("common.offline")}</Text>
          <Text style={{ color: theme.muted, textAlign: "center" }}>{t("search.filtersNeedConnection")}</Text>
        </View>
      )}

      <SearchFilterSheet
        visible={filterOpen}
        filters={filters}
        people={persons}
        isOnline={isOnline}
        locale={i18n.language}
        onChange={setFilters}
        onClose={() => setFilterOpen(false)}
      />
      <SearchSortSheet
        visible={sortOpen}
        sort={shownSort}
        options={availableSorts(ranked)}
        isOnline={isOnline}
        onPick={setChosenSort}
        onClose={() => setSortOpen(false)}
      />
      {selection.overlay}
    </SafeAreaView>
  );
}

/* ---- empty query: recent searches + a friendly prompt -------------------- */

const SUGGESTION_LIMIT = 4;

function useSearchSuggestions(persons: readonly PersonRow[]): string[] {
  const { data: albums } = useReactiveQuery(["search-intro-albums"], readIntroAlbums, NO_INTRO_ALBUMS, {
    tables: ["tag_album", "place_album", "thing_album"],
  });
  const names = persons.flatMap((p) => (p.name ? [p.name] : []));
  const tags = albums.tags.map((tag) => tag.title);
  const half = Math.ceil(SUGGESTION_LIMIT / 2);
  const picked = [...names.slice(0, half), ...tags.slice(0, half)];
  const rest = [...names.slice(half), ...tags.slice(half)];
  return [...picked, ...rest].slice(0, SUGGESTION_LIMIT);
}

function SuggestionChips({ suggestions, onPick }: { suggestions: string[]; onPick: (term: string) => void }) {
  const theme = useTheme();
  if (suggestions.length === 0) return null;
  return (
    <View
      testID="search-suggestions"
      style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, paddingHorizontal: 24, paddingTop: 20 }}
    >
      {suggestions.map((term) => (
        <Pressable
          key={term}
          testID={`search-suggestion-${term}`}
          accessibilityRole="button"
          accessibilityLabel={term}
          onPress={() => onPick(term)}
          style={{
            minHeight: 40,
            justifyContent: "center",
            paddingHorizontal: 16,
            borderRadius: 20,
            backgroundColor: theme.card,
            borderWidth: 1,
            borderColor: theme.border,
          }}
        >
          <Text style={{ color: theme.text, fontSize: 14, fontWeight: "600" }}>{term}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const SHORTCUTS: readonly { key: string; icon: IconName; labelKey: string; href: Href }[] = [
  { key: "favorites", icon: "heart", labelKey: "library.favorites", href: libraryHref("favorites") },
  { key: "videos", icon: "video", labelKey: "library.videos", href: libraryHref("videos") },
  { key: "recent", icon: "recent", labelKey: "library.recent", href: libraryHref("recent") },
  { key: "map", icon: "places", labelKey: "explore.places", href: "/albums/places/map" },
];

type IntroAlbums = { tags: ExploreItem[]; places: ExploreItem[]; things: ExploreItem[] };

const NO_INTRO_ALBUMS: IntroAlbums = { tags: [], places: [], things: [] };

async function readIntroAlbums(db: Parameters<typeof placeAlbumsList>[0]): Promise<IntroAlbums> {
  const toItem = (path: "tags" | "places" | "things") => (a: { id: number; title: string; cover_hashes: string | null; photo_count: number }) => ({
    id: a.id,
    title: a.title,
    coverHash: firstCoverHash(a.cover_hashes),
    photoCount: a.photo_count,
    href: `/albums/${path}/${a.id}` as Href,
  });
  return {
    tags: (await tagAlbumsList(db)).map(toItem("tags")),
    places: (await placeAlbumsList(db)).map(toItem("places")),
    things: (await thingAlbumsList(db)).map(toItem("things")),
  };
}

function SearchIntro({
  recent,
  people,
  onPick,
  onClear,
  onOpenFilters,
}: {
  recent: string[];
  people: PersonRow[];
  onPick: (term: string) => void;
  onClear: () => void;
  onOpenFilters: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { data: albums } = useReactiveQuery(["search-intro-albums"], readIntroAlbums, NO_INTRO_ALBUMS, {
    tables: ["tag_album", "place_album", "thing_album"],
  });
  const tagCovers = useTagCovers();
  const tags = withFallbackCovers(albums.tags, tagCovers);
  const peopleItems: ExploreItem[] = people.map((p) => ({
    id: p.id,
    title: p.name ?? t("faces.unknown"),
    coverHash: p.cover_photo_hash,
    href: `/albums/people/${p.id}` as Href,
  }));
  const nothingToShow = peopleItems.length + tags.length + albums.places.length + albums.things.length === 0;

  return (
    <ScrollView testID="search-intro" contentContainerStyle={{ paddingBottom: 24 }}>
      {recent.length > 0 ? (
        <View style={{ paddingHorizontal: 16 }}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              minHeight: 44,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="recent" size={15} color={theme.muted} />
              <Text style={{ color: theme.muted, fontWeight: "600", fontSize: 13 }}>{t("search.recent")}</Text>
            </View>
            <Pressable
              testID="search-recent-clear"
              accessibilityRole="button"
              accessibilityLabel={t("search.clearRecent")}
              onPress={onClear}
              hitSlop={12}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("search.clearRecent")}</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingBottom: 8 }}>
            {recent.map(term => (
              <Pressable
                key={term}
                testID={`search-recent-${term}`}
                accessibilityRole="button"
                accessibilityLabel={term}
                onPress={() => onPick(term)}
                style={{
                  minHeight: 40,
                  justifyContent: "center",
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                  borderWidth: 1,
                  borderRadius: 20,
                  paddingHorizontal: 16,
                }}
              >
                <Text style={{ color: theme.text, fontSize: 14 }}>{term}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <ScrollView
        horizontal
        testID="search-shortcuts"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingTop: recent.length > 0 ? 12 : 4, paddingBottom: 8 }}
      >
        <ShortcutChip testID="search-filters-open" icon="filter" label={t("search.filters.button")} onPress={onOpenFilters} />
        {SHORTCUTS.map((shortcut) => (
          <ShortcutChip
            key={shortcut.key}
            testID={`search-shortcut-${shortcut.key}`}
            icon={shortcut.icon}
            label={t(shortcut.labelKey)}
            onPress={() => router.push(shortcut.href)}
          />
        ))}
      </ScrollView>

      {peopleItems.length > 0 ? (
        <ExploreSection
          sectionKey="search-people"
          title={t("explore.people")}
          icon="people"
          countLabel={t("explore.peopleCount", { count: peopleItems.length })}
          viewAllHref="/albums/people/all"
          items={peopleItems}
          emptyMessage={t("explore.noPeople")}
          variant="avatar"
          maxItems={16}
        />
      ) : null}
      {tags.length > 0 ? (
        <ExploreSection
          sectionKey="search-tags"
          title={t("explore.tags")}
          icon="tags"
          countLabel={t("explore.tagCount", { count: tags.length })}
          viewAllHref="/albums/tags/all"
          items={tags}
          emptyMessage={t("explore.noTags")}
          maxItems={12}
        />
      ) : null}
      {albums.places.length > 0 ? (
        <ExploreSection
          sectionKey="search-places"
          title={t("explore.places")}
          icon="places"
          countLabel={t("explore.albumCount", { count: albums.places.length })}
          viewAllHref="/albums/places/all"
          items={albums.places}
          emptyMessage={t("explore.noPlaces")}
          maxItems={12}
        />
      ) : null}
      {albums.things.length > 0 ? (
        <ExploreSection
          sectionKey="search-things"
          title={t("explore.things")}
          icon="things"
          countLabel={t("explore.albumCount", { count: albums.things.length })}
          viewAllHref="/albums/things/all"
          items={albums.things}
          emptyMessage={t("explore.noThings")}
          maxItems={12}
        />
      ) : null}

      {nothingToShow ? (
        <View testID="search-intro-empty" style={{ alignItems: "center", paddingHorizontal: 32, paddingTop: 48, gap: 8 }}>
          <Icon name="search" size={44} color={theme.muted} />
          <Text style={{ color: theme.text, fontSize: 17, fontWeight: "700" }}>{t("search.emptyTitle")}</Text>
          <Text style={{ color: theme.muted, fontSize: 13, textAlign: "center" }}>{t("search.emptyHint")}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

function ShortcutChip({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID: string }) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minHeight: 40,
        paddingHorizontal: 14,
        borderRadius: 20,
        backgroundColor: theme.card,
        borderWidth: 1,
        borderColor: theme.border,
      }}
    >
      <Icon name={icon} size={16} color={theme.brand} />
      <Text style={{ color: theme.text, fontSize: 14, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

/* ---- results ------------------------------------------------------------ */

type GridSelection = ReturnType<typeof useGridSelection>;

function onlineTitle(query: string, filters: SearchFilters, t: ReturnType<typeof useTranslation>["t"]): string | null {
  if (filters.similar_to !== undefined) return t("search.similarTitle");
  if (query.length > 0) return null;
  return t("search.filteredResults");
}

function OnlineResults({
  query,
  filters,
  offline,
  items,
  total,
  isLoading,
  isError,
  onRetry,
  rejection,
  onClearFilters,
  pending,
  selection,
  suggestions,
  onPick,
}: {
  query: string;
  filters: SearchFilters;
  offline: OfflineSearchResult;
  items: ReturnType<typeof pigPhotoToItem>[];
  total: number;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  rejection: string | undefined;
  onClearFilters: () => void;
  pending: PendingSearch | undefined;
  selection: GridSelection;
  suggestions: string[];
  onPick: (term: string) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const title = onlineTitle(query, filters, t);
  const hasGroups = offline.people.length + offline.albums.length > 0;
  const noPhotos = !isLoading && !isError && rejection === undefined && items.length === 0;

  if (noPhotos && !hasGroups) {
    return (
      <View testID="search-results" style={{ flex: 1 }}>
        {title ? <ResultBanner testID="search-banner-online" icon="search" color={theme.muted} title={title} /> : null}
        {pending ? <PreparationNotice pending={pending} /> : null}
        <EmptyState
          testID="search-server-grid-empty"
          icon="search"
          title={query.length > 0 ? t("search.noResults", { query }) : t("search.noFilteredResults")}
          actionLabel={hasFilters(filters) ? t("search.filters.clear") : undefined}
          onAction={hasFilters(filters) ? onClearFilters : undefined}
        />
        {hasFilters(filters) ? null : <SuggestionChips suggestions={suggestions} onPick={onPick} />}
      </View>
    );
  }

  return (
    <View testID="search-results" style={{ flex: 1 }}>
      {title ? <ResultBanner testID="search-banner-online" icon="search" color={theme.muted} title={title} /> : null}
      {pending ? <PreparationNotice pending={pending} /> : null}
      <MirrorMatches offline={offline} />
      <View style={{ flex: 1 }}>
        {noPhotos ? null : (
          <SectionLabel
            testID="search-photos-label"
            title={t("search.sectionPhotos")}
            count={isLoading || items.length === 0 ? undefined : total}
          />
        )}
        <PhotoResults
          testID="search-server-grid"
          items={items}
          isLoading={isLoading}
          isError={isError}
          onRetry={onRetry}
          rejection={rejection}
          onClearFilters={hasFilters(filters) ? onClearFilters : undefined}
          emptyMessage={query.length > 0 ? t("search.noResults", { query }) : t("search.noFilteredResults")}
          selection={selection}
        />
      </View>
    </View>
  );
}

function PreparationNotice({ pending }: { pending: PendingSearch }) {
  const theme = useTheme();
  return (
    <View
      testID="search-preparation"
      style={{
        marginHorizontal: 16,
        marginVertical: 6,
        padding: 12,
        borderRadius: 12,
        backgroundColor: theme.card,
        borderWidth: 1,
        borderColor: theme.border,
        gap: 4,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name="processing" size={15} color={theme.brand} />
        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14, flexShrink: 1 }}>{pending.title}</Text>
      </View>
      <Text style={{ color: theme.muted, fontSize: 13 }}>{pending.description}</Text>
      {pending.onAction && pending.actionLabel ? (
        <Pressable
          testID="search-preparation-action"
          accessibilityRole="button"
          disabled={pending.actionLoading}
          onPress={pending.onAction}
          style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center" }}
        >
          {pending.actionLoading ? (
            <ActivityIndicator color={theme.brand} />
          ) : (
            <Text style={{ color: theme.brand, fontWeight: "600" }}>{pending.actionLabel}</Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

function OfflineResults({
  query,
  offline,
  filters,
  suggestions,
  onPick,
}: {
  query: string;
  offline: OfflineSearchResult;
  filters: SearchFilters;
  suggestions: string[];
  onPick: (term: string) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const token = useAccessToken();
  const base = serverAddress();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const photos = offline.photos;
  const empty = photos.length + offline.people.length + offline.albums.length === 0;

  return (
    <View testID="search-offline" style={{ flex: 1 }}>
      <ResultBanner
        testID="search-banner-offline"
        icon="offline"
        color={theme.brand}
        title={t("search.offlineResults")}
        subtitle={t("search.offlineNote")}
      />
      {offlineFilterGaps(filters) ? (
        <Text testID="search-offline-filter-note" style={{ color: theme.muted, fontSize: 12, paddingHorizontal: 16, paddingBottom: 4 }}>
          {t("search.offlineFilterNote")}
        </Text>
      ) : null}
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        {empty ? (
          <View>
            <View testID="search-offline-empty" style={{ padding: 32, alignItems: "center", gap: 6 }}>
              <Icon name="search" size={32} color={theme.muted} />
              <Text style={{ color: theme.muted, textAlign: "center" }}>{t("search.noResults", { query })}</Text>
            </View>
            <SuggestionChips suggestions={suggestions} onPick={onPick} />
          </View>
        ) : null}

        <MirrorMatches offline={offline} capHeight={false} />

        {photos.length > 0 ? (
          <View>
            <SectionLabel title={t("search.sectionPhotos")} count={photos.length} />
            <View
              testID="search-offline-grid"
              style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 14, gap: 4 }}
            >
              {photos.map(p => (
                <Pressable
                  key={p.id}
                  testID={`search-offline-photo-${p.image_hash}`}
                  accessibilityRole="imagebutton"
                  onPress={() => router.push(photoRoute({ key: p.image_hash, imageHash: p.image_hash }))}
                >
                  <Image
                    style={{ width: 110, height: 110, borderRadius: 6, backgroundColor: theme.card }}
                    source={{ uri: squareThumbnailUrl(base, p.image_hash), headers }}
                    contentFit="cover"
                    cachePolicy="disk"
                  />
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

/**
 * The mirror-backed result groups (people / albums / places / things / tags).
 * Always rendered from SQLite, online or off, so they answer with no latency.
 * `capHeight` bounds them to a slice of the viewport when a photo grid sits
 * below, so the grid never gets squeezed off screen.
 */
function MirrorMatches({ offline, capHeight = true }: { offline: OfflineSearchResult; capHeight?: boolean }) {
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const groups = useMemo(() => groupAlbumHits(offline.albums), [offline.albums]);
  const hasAny =
    offline.people.length + groups.albums.length + groups.places.length + groups.things.length + groups.tags.length > 0;
  if (!hasAny) return null;

  const body = (
    <>
      {offline.people.length > 0 ? <PeopleStrip people={offline.people} /> : null}
      <AlbumStrip sectionKey="albums" title={t("search.sectionAlbums")} hits={groups.albums} />
      <AlbumStrip sectionKey="places" title={t("search.sectionPlaces")} hits={groups.places} />
      <AlbumStrip sectionKey="things" title={t("search.sectionThings")} hits={groups.things} />
      <AlbumStrip sectionKey="tags" title={t("search.sectionTags")} hits={groups.tags} />
    </>
  );

  if (!capHeight) return <View testID="search-groups">{body}</View>;
  return (
    <ScrollView testID="search-groups" style={{ flexGrow: 0, maxHeight: Math.round(height * 0.38) }}>
      {body}
    </ScrollView>
  );
}

function PeopleStrip({ people }: { people: SearchPersonHit[] }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const token = useAccessToken();
  const base = serverAddress();
  const headers = useMemo(() => mediaHeaders(token), [token]);

  return (
    <View>
      <SectionLabel title={t("search.sectionPeople")} count={people.length} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
      >
        {people.map(p => (
          <Pressable
            key={p.id}
            testID={`search-person-${p.id}`}
            accessibilityRole="button"
            accessibilityLabel={p.name ?? t("faces.unknown")}
            onPress={() => router.push(`/albums/people/${p.id}`)}
            style={{ alignItems: "center", width: 80 }}
          >
            {p.cover_photo_hash ? (
              <Image
                style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: theme.card }}
                source={{ uri: squareThumbnailUrl(base, p.cover_photo_hash), headers }}
                contentFit="cover"
                cachePolicy="disk"
              />
            ) : (
              <View
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: 36,
                  backgroundColor: theme.card,
                  borderWidth: 1,
                  borderColor: theme.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="people" size={24} color={theme.muted} />
              </View>
            )}
            <Text numberOfLines={2} style={{ color: theme.text, fontSize: 13, marginTop: 4, textAlign: "center" }}>
              {p.name ?? t("faces.unknown")}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function AlbumStrip({
  sectionKey,
  title,
  hits,
}: {
  sectionKey: string;
  title: string;
  hits: SearchAlbumHit[];
}) {
  const theme = useTheme();
  const router = useRouter();
  if (hits.length === 0) return null;

  return (
    <View testID={`search-group-${sectionKey}`}>
      <SectionLabel title={title} count={hits.length} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
      >
        {hits.map(a => (
          <Pressable
            key={`${a.kind}-${a.id}`}
            testID={`search-album-${a.kind}-${a.id}`}
            accessibilityRole="button"
            accessibilityLabel={a.title}
            onPress={() => router.push(ALBUM_HREF[a.kind](a.id))}
            style={{
              minHeight: 44,
              justifyContent: "center",
              paddingHorizontal: 14,
              borderRadius: 22,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.border,
            }}
          >
            <Text numberOfLines={1} style={{ color: theme.text, fontSize: 14, maxWidth: 200 }}>
              {a.title}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/** The server-backed photo grid plus its loading / error / empty states. */
function PhotoResults({
  items,
  isLoading,
  isError,
  onRetry,
  emptyMessage,
  testID,
  selection,
  rejection,
  onClearFilters,
}: {
  items: ReturnType<typeof pigPhotoToItem>[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  rejection: string | undefined;
  onClearFilters: (() => void) | undefined;
  emptyMessage: string;
  testID: string;
  selection: GridSelection;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const token = useAccessToken();
  const base = serverAddress();

  if (isLoading && items.length === 0) {
    return (
      <View testID={`${testID}-loading`} accessibilityLabel={t("search.searching")} style={{ flex: 1 }}>
        <GridSkeleton />
      </View>
    );
  }

  if (rejection !== undefined && items.length === 0) {
    return (
      <View
        testID={`${testID}-rejected`}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 10 }}
      >
        <Text style={{ color: theme.muted, textAlign: "center" }}>
          {rejection ? t("search.rejectedWith", { reason: rejection }) : t("search.rejected")}
        </Text>
        {onClearFilters ? (
          <Pressable
            testID={`${testID}-clear-filters`}
            accessibilityRole="button"
            onPress={onClearFilters}
            style={{
              minHeight: 44,
              justifyContent: "center",
              paddingHorizontal: 20,
              borderRadius: 22,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.border,
            }}
          >
            <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("search.filters.clear")}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (isError && items.length === 0) {
    return (
      <View
        testID={`${testID}-error`}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 10 }}
      >
        <Text style={{ color: theme.muted, textAlign: "center" }}>{t("search.error")}</Text>
        <Pressable
          testID={`${testID}-retry`}
          accessibilityRole="button"
          accessibilityLabel={t("common.retry")}
          onPress={onRetry}
          style={{
            minHeight: 44,
            justifyContent: "center",
            paddingHorizontal: 20,
            borderRadius: 22,
            backgroundColor: theme.card,
            borderWidth: 1,
            borderColor: theme.border,
          }}
        >
          <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("common.retry")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <MirrorGrid
      testID={testID}
      items={items}
      serverAddress={base}
      accessToken={token}
      onPressItem={(item: GridItem) => {
        if (selection.active) selection.toggle(item);
        else if (item.imageHash) router.push(photoRoute(item));
      }}
      onLongPressItem={selection.enter}
      selectionActive={selection.active}
      isSelected={selection.isSelected}
      ListEmptyComponent={
        <View testID={`${testID}-empty`} style={{ padding: 32, alignItems: "center", gap: 6 }}>
          <Icon name="search" size={32} color={theme.muted} />
          <Text style={{ color: theme.muted, textAlign: "center" }}>{emptyMessage}</Text>
        </View>
      }
    />
  );
}

/* ---- small presentational bits ------------------------------------------ */

function SectionLabel({ title, count, testID }: { title: string; count?: number; testID?: string }) {
  const theme = useTheme();
  return (
    <View testID={testID} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 8 }}>
      <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14 }}>{title}</Text>
      {count != null ? <Text style={{ color: theme.muted, fontSize: 12 }}>{count}</Text> : null}
    </View>
  );
}

function ResultBanner({
  icon,
  color,
  title,
  subtitle,
  testID,
}: {
  icon: "search" | "offline";
  color: string;
  title: string;
  subtitle?: string;
  testID: string;
}) {
  const theme: ThemeColors = useTheme();
  return (
    <View
      testID={testID}
      style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingBottom: 4 }}
    >
      <Icon name={icon} size={15} color={color} />
      <View style={{ flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ color, fontWeight: "700", fontSize: 13 }}>
          {title}
        </Text>
        {subtitle ? <Text style={{ color: theme.muted, fontSize: 12 }}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}
