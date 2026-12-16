import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter, type Href } from "expo-router";
import { ExploreSection, type ExploreItem } from "@/components/ExploreSection";
import { FloatingTopBar, TopBarButton, useTopBarInset } from "@/components/FloatingTopBar";
import { TextPromptModal } from "@/components/TextPromptModal";
import { Icon, type IconName } from "@/components/Icon";
import {
  allSyncState,
  autoAlbums,
  emptyFilterCounts,
  filterCounts,
  firstCoverHash,
  people,
  placeAlbumsList,
  SYNC_ENTITIES,
  tagAlbumsList,
  thingAlbumsList,
  userAlbums,
  type AppDatabase,
  type PhotoFilter,
  type SyncEntity,
} from "@librephotos/local-db";
import { LIBRARY_VIEWS, QUICK_VIEWS, libraryHref } from "@/features/photos/libraryViews";
import { useReactiveQuery } from "@/db/provider";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { useTheme, type ThemeColors } from "@/theme";
import { useFacesReviewCount } from "@/features/faces/useFaceList";
import { useDuplicateCounts, useStackCount } from "@/features/organize/organizeCounts";
import { useMutations } from "@/mutations/useMutations";
import { useTagCovers, withFallbackCovers } from "./tagCovers";
import { canManageAlbum } from "./useDeleteAlbum";
import { joinSummary, shortDay } from "./albumSummary";

const CARD_PREVIEW = 12;
const PENDING = ["pending"] as const;
const AVATAR_PREVIEW = 16;

type EventItem = ExploreItem & { timestamp: number | null };

type ExploreData = {
  user: ExploreItem[];
  sharedWithMe: ExploreItem[];
  people: ExploreItem[];
  things: ExploreItem[];
  tags: ExploreItem[];
  places: ExploreItem[];
  events: EventItem[];
  /** Photo counts of the library views (favorites, videos, trash, …). */
  counts: Record<PhotoFilter, number>;
  /** Entities whose first full sync has not finished yet → show skeletons. */
  seeding: Set<SyncEntity>;
};

const LOADING_EXPLORE: ExploreData = {
  user: [],
  sharedWithMe: [],
  people: [],
  things: [],
  tags: [],
  places: [],
  events: [],
  counts: emptyFilterCounts(),
  seeding: new Set<SyncEntity>(["user_album", "person", "thing_album", "tag_album", "place_album", "auto_album"]),
};

/**
 * Read every hub section in one pass over the mirror. A single reactive query
 * keeps the whole screen consistent (one re-run per DB commit) and keeps the
 * screen offline-capable: nothing here touches the network.
 *
 * Only `LIMIT`-worth of rows are needed for the strips, but the *counts* come
 * from the same lists, which is what the frontend shows too ("N albums" is the
 * number of albums, not of photos).
 */
export async function readExplore(
  db: AppDatabase,
  labels: { unknownPerson: string },
  ownerId: number | null = null
): Promise<ExploreData> {
  const seeded = new Set<SyncEntity>();
  for (const row of (await allSyncState(db))) {
    const entity = SYNC_ENTITIES.find((e) => e === row.entity);
    if (entity && row.last_full_sync != null) seeded.add(entity);
  }
  const seeding = new Set<SyncEntity>(
    (["user_album", "person", "thing_album", "tag_album", "place_album", "auto_album"] as const).filter(
      e => !seeded.has(e)
    )
  );

  const albums = await userAlbums(db);
  const toAlbumItem = (a: (typeof albums)[number]): ExploreItem => ({
    id: a.id,
    title: a.title,
    coverHash: a.cover_hash,
    photoCount: a.photo_count,
    href: `/albums/user/${a.id}` as Href,
  });

  return {
    user: albums.filter((a) => canManageAlbum(a.owner_id, ownerId)).map(toAlbumItem),
    sharedWithMe: albums.filter((a) => !canManageAlbum(a.owner_id, ownerId)).map(toAlbumItem),
    people: (await people(db)).map(p => ({
      id: p.id,
      title: p.name ?? labels.unknownPerson,
      coverHash: p.cover_photo_hash,
      href: `/albums/people/${p.id}` as Href,
    })),
    things: (await thingAlbumsList(db)).map(a => ({
      id: a.id,
      title: a.title,
      coverHash: firstCoverHash(a.cover_hashes),
      photoCount: a.photo_count,
      href: `/albums/things/${a.id}` as Href,
    })),
    tags: (await tagAlbumsList(db)).map(a => ({
      id: a.id,
      title: a.title,
      coverHash: firstCoverHash(a.cover_hashes),
      photoCount: a.photo_count,
      href: `/albums/tags/${a.id}` as Href,
    })),
    places: (await placeAlbumsList(db)).map(a => ({
      id: a.id,
      title: a.title,
      coverHash: firstCoverHash(a.cover_hashes),
      photoCount: a.photo_count,
      href: `/albums/places/${a.id}` as Href,
    })),
    events: (await autoAlbums(db)).map(a => ({
      id: a.id,
      title: a.title,
      coverHash: a.cover_hash,
      photoCount: a.photo_count,
      timestamp: a.timestamp,
      href: `/albums/events/${a.id}` as Href,
    })),
    counts: await filterCounts(db, LIBRARY_VIEWS.map((v) => v.filter), { ownerId }),
    seeding,
  };
}

/**
 * The Collections tab. No title bar: quick tiles for the most used views
 * (favorites, videos, recently added, trash) start at the top, then an
 * "Explore" hub that mirrors the web frontend's
 * `/album` route — one section per category (My Albums, People, Things, Tags,
 * Places, Auto Created Albums, Folders), each with a category icon, a live
 * count, a "View all ›" affordance and a horizontal strip of preview cards.
 */
export function ExploreScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const isOnline = useOnlineStatus();
  const unknownPerson = t("faces.unknown");
  const userId = useAuthStore((s) => s.userId);
  const { data } = useReactiveQuery(
    ["explore", unknownPerson, userId],
    (db) => readExplore(db, { unknownPerson }, userId),
    LOADING_EXPLORE
  );
  const topInset = useTopBarInset();
  const router = useRouter();
  const moreViews = LIBRARY_VIEWS.filter((v) => !QUICK_VIEWS.includes(v.filter));
  const tagCovers = useTagCovers();
  const tags = withFallbackCovers(data.tags, tagCovers);
  const facesToCheck = useFacesReviewCount(isOnline);
  const duplicates = useDuplicateCounts(PENDING, isOnline).pending;
  const stacks = useStackCount(isOnline);
  const showThings = data.things.length > 0 || data.seeding.has("thing_album");
  const showPlaces = data.places.length > 0 || data.seeding.has("place_album");
  const mutations = useMutations();
  const [creating, setCreating] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const events = data.events.map((event) => ({
    ...event,
    subtitle: joinSummary([
      shortDay(event.timestamp, i18n.language),
      event.photoCount != null ? t("explore.photoCount", { count: event.photoCount }) : null,
    ]),
  }));

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView
        testID="explore-screen"
        contentContainerStyle={{ paddingTop: topInset, paddingBottom: 32 }}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const next = e.nativeEvent.contentOffset.y > 0;
          if (next !== scrolled) setScrolled(next);
        }}
      >
        <View testID="collections-quick" style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, paddingHorizontal: 16, paddingBottom: 8 }}>
          {QUICK_VIEWS.map((filter) => {
            const view = LIBRARY_VIEWS.find((v) => v.filter === filter);
            if (!view) return null;
            return (
              <QuickTile
                key={filter}
                testID={`collections-quick-${filter}`}
                icon={view.icon}
                label={t(view.titleKey)}
                count={data.counts[filter]}
                onPress={() => router.push(libraryHref(filter))}
                theme={theme}
              />
            );
          })}
        </View>

        <ExploreSection
          sectionKey="user"
          title={t("explore.myAlbums")}
          icon="myAlbums"
          countLabel={t("explore.albumCount", { count: data.user.length })}
          viewAllHref="/albums/user/all"
          items={data.user}
          isSeeding={data.seeding.has("user_album")}
          emptyMessage={t("explore.noAlbums")}
          maxItems={CARD_PREVIEW}
        />

        <ExploreSection
          sectionKey="people"
          title={t("explore.people")}
          icon="people"
          countLabel={t("explore.peopleCount", { count: data.people.length })}
          viewAllHref="/albums/people/all"
          items={data.people}
          isSeeding={data.seeding.has("person")}
          emptyMessage={t("explore.noPeople")}
          action={{
            label: facesToCheck ? t("explore.facesToCheck", { count: facesToCheck }) : t("faces.title"),
            href: "/albums/faces",
          }}
          variant="avatar"
          maxItems={AVATAR_PREVIEW}
        />

        {showThings ? (
          <ExploreSection
            sectionKey="things"
            title={t("explore.things")}
            icon="things"
            countLabel={t("explore.albumCount", { count: data.things.length })}
            viewAllHref="/albums/things/all"
            items={data.things}
            isSeeding={data.seeding.has("thing_album")}
            emptyMessage={t("explore.noThings")}
            maxItems={CARD_PREVIEW}
          />
        ) : null}

        {tags.length > 0 || data.seeding.has("tag_album") ? (
          <ExploreSection
            sectionKey="tags"
            title={t("explore.tags")}
            icon="tags"
            countLabel={t("explore.tagCount", { count: tags.length })}
            viewAllHref="/albums/tags/all"
            items={tags}
            isSeeding={data.seeding.has("tag_album")}
            emptyMessage={t("explore.noTags")}
            maxItems={CARD_PREVIEW}
          />
        ) : null}

        {showPlaces ? (
          <ExploreSection
            sectionKey="places"
            title={t("explore.places")}
            icon="places"
            countLabel={t("explore.albumCount", { count: data.places.length })}
            viewAllHref="/albums/places/all"
            items={data.places}
            isSeeding={data.seeding.has("place_album")}
            emptyMessage={t("explore.noPlaces")}
            action={{ label: t("explore.map"), href: "/albums/places/map" }}
            maxItems={CARD_PREVIEW}
          />
        ) : null}

        {events.length > 0 || data.seeding.has("auto_album") ? (
          <ExploreSection
            sectionKey="events"
            title={t("explore.autoAlbums")}
            icon="events"
            countLabel={t("explore.eventCount", { count: events.length })}
            viewAllHref="/albums/events/all"
            items={events}
            isSeeding={data.seeding.has("auto_album")}
            emptyMessage={t("explore.noEvents")}
            maxItems={CARD_PREVIEW}
          />
        ) : null}

        {data.sharedWithMe.length > 0 ? (
          <ExploreSection
            sectionKey="shared"
            title={t("explore.sharedWithYou")}
            icon="sharing"
            countLabel={t("explore.albumCount", { count: data.sharedWithMe.length })}
            viewAllHref="/albums/user/all"
            items={data.sharedWithMe}
            emptyMessage={t("explore.noAlbums")}
            maxItems={CARD_PREVIEW}
          />
        ) : null}

        <Text style={{ color: theme.text, fontSize: 17, fontWeight: "700", paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 }}>
          {t("collections.more")}
        </Text>
        <View style={{ marginHorizontal: 16, backgroundColor: theme.card, borderRadius: 14, overflow: "hidden" }}>
          {showPlaces ? null : (
            <MoreRow
              testID="collections-more-places"
              icon="places"
              label={t("explore.places")}
              onPress={() => router.push("/albums/places/map")}
              theme={theme}
            />
          )}
          {showThings ? null : (
            <MoreRow
              testID="collections-more-things"
              icon="things"
              label={t("explore.things")}
              count={0}
              onPress={() => router.push("/albums/things/all")}
              theme={theme}
            />
          )}
          <MoreRow
            testID="collections-more-folders"
            icon="folders"
            label={t("explore.folders")}
            onPress={() => router.push("/albums/folders/root")}
            theme={theme}
          />
          {moreViews.map((view) => (
            <MoreRow
              key={view.filter}
              testID={`collections-more-${view.filter}`}
              icon={view.icon}
              label={t(view.titleKey)}
              count={data.counts[view.filter]}
              onPress={() => router.push(libraryHref(view.filter))}
              theme={theme}
            />
          ))}
          <MoreRow
            testID="collections-more-sharing"
            icon="sharing"
            label={t("collections.sharing")}
            onPress={() => router.push("/sharing")}
            theme={theme}
            last
          />
        </View>

        <Text style={{ color: theme.text, fontSize: 17, fontWeight: "700", paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 }}>
          {t("collections.organizing")}
        </Text>
        <View style={{ marginHorizontal: 16, backgroundColor: theme.card, borderRadius: 14, overflow: "hidden" }}>
          <MoreRow
            testID="collections-organize-duplicates"
            icon="similar"
            label={t("collections.duplicates")}
            count={duplicates}
            onPress={() => router.push("/albums/duplicates")}
            theme={theme}
          />
          <MoreRow
            testID="collections-organize-stacks"
            icon="stack"
            label={t("collections.stacks")}
            count={stacks}
            onPress={() => router.push("/albums/stacks")}
            theme={theme}
            last
          />
        </View>
      </ScrollView>
      <FloatingTopBar divider={scrolled}>
        <TopBarButton testID="collections-new-album" icon="plus" label={t("mutations.newAlbum")} onPress={() => setCreating(true)} />
      </FloatingTopBar>
      <TextPromptModal
        visible={creating}
        title={t("mutations.newAlbum")}
        placeholder={t("mutations.albumName")}
        submitLabel={t("mutations.create")}
        testID="collections-new-album-prompt"
        onSubmit={(value) => {
          setCreating(false);
          if (value) void mutations.createAlbum(value, []);
        }}
        onCancel={() => setCreating(false)}
      />
    </View>
  );
}

function QuickTile({
  icon,
  label,
  count,
  onPress,
  theme,
  testID,
}: {
  icon: IconName;
  label: string;
  count: number;
  onPress: () => void;
  theme: ThemeColors;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      style={{ flexBasis: "47%", flexGrow: 1, backgroundColor: theme.card, borderRadius: 14, padding: 14, gap: 10 }}
    >
      <Icon name={icon} size={22} color={theme.brand} />
      <View>
        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{label}</Text>
        <Text style={{ color: theme.muted, fontSize: 12 }}>{count}</Text>
      </View>
    </Pressable>
  );
}

function MoreRow({
  icon,
  label,
  count,
  onPress,
  theme,
  testID,
  last = false,
}: {
  icon: IconName;
  label: string;
  count?: number;
  onPress: () => void;
  theme: ThemeColors;
  testID: string;
  last?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: theme.border,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1, opacity: count === 0 ? 0.5 : 1 }}>
        <Icon name={icon} size={20} color={theme.text} />
        <Text style={{ color: theme.text, fontWeight: "600", flex: 1 }}>{label}</Text>
        {count != null ? <Text style={{ color: theme.muted }}>{count}</Text> : null}
      </View>
      <Icon name="viewAll" size={18} color={theme.muted} />
    </Pressable>
  );
}
