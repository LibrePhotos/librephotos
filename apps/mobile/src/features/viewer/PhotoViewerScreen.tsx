import { StatusBar } from "expo-status-bar";
import { ThemeOverride, viewerSheetTheme } from "@/theme";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, View, useWindowDimensions } from "react-native";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  bigThumbnailUrl,
  embeddedMediaUrl,
  mediaHeaders,
  photoUrl,
  squareThumbnailUrl,
  videoUrl,
  type People,
} from "@librephotos/api-client";
import { useDb } from "@/db/provider";
import {
  personIdByName,
  remotePhotoIdByHash,
  type PhotoAlbumRow,
  type ViewerSlide,
} from "@librephotos/local-db";
import { useMutations } from "@/mutations/useMutations";
import { TextPromptModal } from "@/components/TextPromptModal";
import { AlbumPickerSheet } from "@/components/AlbumPickerSheet";
import { PEEK_FRACTION, type SheetDetent } from "@/components/BottomSheet";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { goBackOr } from "@/lib/navigation";
import { formatShortDate, formatTime } from "@/lib/format";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { useStackActions } from "@/features/organize/useStackActions";
import { AssignNameSheet } from "@/features/faces/AssignNameSheet";
import { useFaceEdits } from "@/features/faces/useFaceEdits";
import { useViewerData } from "./useViewerData";
import { useAfterFirstPaint } from "./useAfterFirstPaint";
import { useViewerWindow } from "./useViewerWindow";
import { seedSlideFromParams, threadAlbumFromParams } from "./route";
import { PhotoInfoSheet } from "./PhotoInfoSheet";
import { ViewerChromeLayer } from "./ViewerChromeLayer";
import { ZoomableImage } from "./ZoomableImage";
import { VideoSlide } from "./VideoSlide";
import { FaceOverlay } from "./FaceOverlay";
import { isMotionType, slideSource, type SlideSource } from "./originalSource";
import { useOriginalOnZoom } from "./useOriginalOnZoom";
import { ChromeButton, withVersion } from "./ViewerChrome";
import { ViewerEditSheet, ViewerMoreSheet } from "./ViewerSheets";
import { PhotoLinkSheet } from "@/features/links/PhotoLinkSheet";
import type { ViewerActionBarProps } from "./ViewerActionBar";
import { TimestampPickerModal } from "./TimestampPickerModal";
import { LocationEditModal } from "./LocationEditModal";
import { TagsEditModal } from "./TagsEditModal";
import { usePhotoTags } from "./usePhotoTags";
import { useViewerEdits } from "./useViewerEdits";
import { filenameFromPaths } from "./exif";
import type { TagsState } from "./InfoSections";
import { useGenerateCaption } from "./useGenerateCaption";
import { OcrOverlay } from "./OcrOverlay";
import { LiveTextBar, OcrTextSheet } from "./OcrTextSheet";
import { MotionPhotoClip } from "./MotionPhotoClip";
import { useMotionPhoto } from "./useMotionPhoto";
import { saveOptions, variantUrl } from "./saveFileToDevice";
import { useSaveVariant } from "./useSaveVariant";
import { useCopyText } from "./useCopyText";

const PAGER_VIEWABILITY = { itemVisiblePercentThreshold: 60 };
const SLIDESHOW_MS = 4000;
const TOP_BAR_HEIGHT = 50;

/**
 * Full-screen viewer — the mobile answer to the web lightbox (see
 * `plans/mobile-v2/07-lightbox-parity.md`).
 *
 * Pages horizontally over the current timeline context (from the mirror),
 * opening at the tapped photo. Chrome (top bar, filmstrip, action bar) toggles
 * on a single tap; the info surface is a draggable bottom sheet, because a phone
 * has no room for the web's 400px sidebar.
 *
 * The route param is *any* identity the grid can hand it: a remote photo id, an
 * image hash, or a local asset id. It used to be an image hash only, and callers
 * guarded with `if (item.imageHash)` — so tapping a camera-roll photo that had
 * not been hashed yet did literally nothing, which is why the lightbox was
 * reported as "not implemented". Local-only slides render from their
 * `ph://` / `content://` uri and say, in the sheet, why the server-side sections
 * are empty rather than showing blanks.
 *
 * ## The first frame
 *
 * Device report: "clicking on a photo to open up a lightbox takes a while".
 * Nothing on the critical path to painting the tapped photo may touch the
 * timeline. The grid seeds the route with the slide it already has (`./route`),
 * so frame one is that photo and nothing else; the pager window (`useViewerWindow`),
 * the detail payload, the album rows and the neighbour prefetch all arrive after
 * it. See `useAfterFirstPaint` for what is deferred and why.
 */
export function PhotoViewerScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const routeId = params.id;
  // Frozen for the life of this screen instance: the viewer is opened at one
  // photo and pages from there, so a param identity change must not re-key the
  // pager.
  const [id] = useState(routeId);
  const [seed] = useState(() => seedSlideFromParams(params));
  const [threadAlbumId] = useState(() => threadAlbumFromParams(params));
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const db = useDb();
  const token = useAccessToken();
  const base = serverAddress();
  const mutations = useMutations();
  const isOnline = useOnlineStatus();
  const insets = useSafeAreaInsets();
  const pushToast = useToastStore((s) => s.push);
  const { width, height } = useWindowDimensions();
  const headers = useMemo(() => mediaHeaders(token), [token]);

  const [chromeVisible, setChromeVisible] = useState(true);
  const [detent, setDetent] = useState<SheetDetent>("hidden");
  const [currentKey, setCurrentKey] = useState<string | undefined>(undefined);
  const [pickingAlbum, setPickingAlbum] = useState(false);
  const [editingTimestamp, setEditingTimestamp] = useState(false);
  const [editingLocation, setEditingLocation] = useState(false);
  const [editingTags, setEditingTags] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [linkPhotoId, setLinkPhotoId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [renamingPerson, setRenamingPerson] = useState<People | null>(null);
  const [reassigningFace, setReassigningFace] = useState<People | null>(null);
  const faceEdits = useFaceEdits();
  const [highlightedFace, setHighlightedFace] = useState<number | null>(null);
  const [liveText, setLiveText] = useState(false);
  const [ocrSheetOpen, setOcrSheetOpen] = useState(false);
  const [slideshow, setSlideshow] = useState(false);

  const listRef = useRef<FlashListRef<ViewerSlide>>(null);
  const ready = useAfterFirstPaint();

  // Pager context: a window of the timeline (mirror) *around* the tapped photo,
  // remote and local rows alike, extended as the user swipes. Starts as the one
  // seeded slide so the first frame owes the database nothing.
  const [currentIndex, setCurrentIndex] = useState(0);
  const { slides, restoreIndex, restored } = useViewerWindow({ id: id ?? "", seed, currentIndex });

  const current = useMemo(
    () => slides.find((s) => s.key === currentKey) ?? slides[currentIndex] ?? slides[0],
    [slides, currentKey, currentIndex]
  );

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: { key?: string | number | null; index?: number | null }[] }) => {
      const first = viewableItems[0];
      if (typeof first?.key === "string") setCurrentKey(first.key);
      if (typeof first?.index === "number") setCurrentIndex(first.index);
    }
  ).current;

  /**
   * The window grows at both ends, and growth at the *start* shifts every index
   * under the pager — FlashList only maintains visible content position for
   * vertical lists, so a horizontal pager has to re-anchor itself. Slides are
   * exactly one screen wide, so the target index is unambiguous. This also
   * covers the first hand-off, from the single seeded slide to the real window.
   */
  const pendingAnchor = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (restoreIndex == null) return;
    if (restoreIndex !== currentIndex) {
      pendingAnchor.current = restoreIndex;
      void listRef.current?.scrollToOffset({ offset: restoreIndex * width, animated: false });
      setCurrentIndex(restoreIndex);
    }
    restored();
    // `currentIndex` is the value being corrected, not an input to the correction.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoreIndex, restored]);

  // A new slide is a new subject: a face box from the previous photo would be
  // drawn over an unrelated one.
  useEffect(() => setHighlightedFace(null), [currentKey]);

  /* ---- data ------------------------------------------------------------ */

  const { hash, flags, summary, local, albums, detail, mapsDisabled, captioningAvailable, timestamp } = useViewerData(
    current,
    ready
  );
  const remoteId = current?.remote_id ?? null;
  // Zooming into the active slide loads its original (#2743).
  const zoom = useOriginalOnZoom(current?.key);
  const { zoomedOnce, attempt, onZoomChange, onProgress, onLoad, onError } = zoom;
  const edits = useViewerEdits();
  const versions = edits.thumbnailVersions;
  const stackActions = useStackActions();
  // Tags are not mirrored: read them only while the sheet that shows them is open.
  const tagsQuery = usePhotoTags(summary?.id ?? null, ready && isOnline && detent !== "hidden");
  const userId = useAuthStore((s) => s.userId);
  const ownsPhoto = summary !== null && userId !== null && summary.owner_id === userId;
  const generateCaption = useGenerateCaption();
  const saveVariant = useSaveVariant();
  const motion = useMotionPhoto(current?.key);

  const ocrText = detail.detail?.ocr?.text ?? "";
  const ocrBlocks = useMemo(() => detail.detail?.ocr?.blocks ?? [], [detail.detail]);
  const hasOcr = ocrBlocks.length > 0 && current?.type !== "video";
  const isMotion =
    !!current?.image_hash &&
    !current.local_uri &&
    (isMotionType(current.type) || (detail.detail?.embedded_media.length ?? 0) > 0);

  const copyText = useCopyText();
  const { stop: stopMotion } = motion;
  const motionFailed = useCallback(() => {
    stopMotion();
    pushToast({ level: "error", message: t("viewer.motionError") });
  }, [stopMotion, pushToast, t]);

  /* ---- neighbour preloading -------------------------------------------- */

  // The web lightbox preloads prev/main/next; mobile widens that to ±2 because
  // a swipe is faster and cheaper to start than a click. expo-image's disk cache
  // makes the work durable, so this doubles as offline warming. Deferred: it is
  // work for the *next* photo, and it competes with decoding this one.
  useEffect(() => {
    if (!ready) return;
    const index = slides.findIndex((s) => s.key === current?.key);
    if (index < 0) return;
    const urls = [index - 2, index - 1, index + 1, index + 2].flatMap((i) => {
      const s: ViewerSlide | undefined = slides[i];
      return s && !s.local_uri && s.image_hash
        ? [withVersion(bigThumbnailUrl(base, s.image_hash), versions[s.image_hash])]
        : [];
    });
    if (urls.length === 0) return;
    // Guarded: the jest expo-image stub has no prefetch, and neither does an
    // older runtime — preloading is an optimization, never a requirement.
    void Image.prefetch?.(urls, { cachePolicy: "disk", headers });
  }, [ready, slides, current?.key, base, headers, versions]);

  /* ---- mutations ------------------------------------------------------- */

  const toggleFavorite = useCallback(() => {
    if (hash && flags) void mutations.favorite([hash], flags.is_favorite === 0);
  }, [hash, flags, mutations]);
  const toggleHide = useCallback(() => {
    if (hash && flags) void mutations.hide([hash], flags.hidden === 0);
  }, [hash, flags, mutations]);
  const toggleTrash = useCallback(() => {
    if (hash && flags) void mutations.trash([hash], flags.in_trashcan === 0);
  }, [hash, flags, mutations]);
  const toggleArchive = useCallback(() => {
    if (hash && flags) void mutations.archive([hash], flags.archived === 0);
  }, [hash, flags, mutations]);
  const rate = useCallback(
    (r: number) => {
      if (hash) void mutations.rate(hash, r);
    },
    [hash, mutations]
  );
  const saveCaption = useCallback(
    (caption: string) => {
      if (hash) void mutations.caption(hash, caption);
    },
    [hash, mutations]
  );
  const removeFromAlbum = useCallback(
    (album: PhotoAlbumRow) => {
      if (hash && summary) void mutations.removeFromAlbum(album.id, album.title, [summary.id], [hash]);
    },
    [hash, summary, mutations]
  );
  const renamePerson = useCallback(
    async (name: string) => {
      const person = renamingPerson;
      setRenamingPerson(null);
      if (!person) return;
      const personId = await personIdByName(db, person.name);
      if (personId == null) {
        // Renaming needs the mirrored person row: the outbox payload is keyed by
        // person id, and the face payload only carries a name.
        pushToast({ level: "error", message: t("viewer.renameUnavailable") });
        return;
      }
      void mutations.renamePerson(personId, name);
    },
    [renamingPerson, db, mutations, pushToast, t]
  );

  const reassignFace = useCallback(
    (name: string) => {
      const face = reassigningFace;
      setReassigningFace(null);
      if (face && name !== face.name) void faceEdits.label([face.face_id], name, hash ?? undefined);
    },
    [reassigningFace, faceEdits, hash]
  );

  const removeFace = useCallback(
    (person: People) => {
      Alert.alert(t("viewer.removeFaceTitle", { name: person.name }), t("viewer.removeFaceMessage", { name: person.name }), [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("viewer.removeFace"),
          style: "destructive",
          onPress: () => {
            setHighlightedFace(null);
            void faceEdits.remove([person.face_id], hash ?? undefined);
          },
        },
      ]);
    },
    [faceEdits, hash, t]
  );

  /* ---- online-only actions --------------------------------------------- */

  const share = useCallback(() => {
    if (current) void edits.share(current, filenameFromPaths(detail.detail?.image_path));
  }, [current, detail.detail, edits]);

  const deletePermanently = useCallback(() => {
    // Gone for good: there is nothing left here to look at.
    if (hash) edits.confirmDeletePermanently([hash], () => goBackOr(router, "/(tabs)/photos"));
  }, [hash, edits, router]);

  const tags: TagsState = !isOnline
    ? { kind: "offline" }
    : tagsQuery.isError
      ? { kind: "error" }
      : tagsQuery.data
        ? { kind: "loaded", tags: tagsQuery.data }
        : { kind: "loading" };

  /* ---- navigation ------------------------------------------------------ */

  const openPhoto = useCallback(
    (imageHash: string) => {
      const index = slides.findIndex((s) => s.image_hash === imageHash);
      if (index >= 0) {
        // Already in this pager's window — scroll rather than stack a screen.
        void listRef.current?.scrollToIndex({ index, animated: true });
        setCurrentKey(slides[index].key);
        setCurrentIndex(index);
        return;
      }
      router.push(`/photo/${imageHash}`);
    },
    [slides, router]
  );

  const openPerson = useCallback(
    async (name: string) => {
      const personId = await personIdByName(db, name);
      if (personId != null) router.push(`/(tabs)/albums/people/${personId}`);
      else router.push(`/(tabs)/search?q=${encodeURIComponent(name)}`);
    },
    [db, router]
  );

  const openAlbum = useCallback(
    (album: PhotoAlbumRow) => {
      router.push(
        album.kind === "user" ? `/(tabs)/albums/user/${album.id}` : `/(tabs)/albums/events/${album.id}`
      );
    },
    [router]
  );

  const startSlideshow = useCallback(() => {
    setChromeVisible(false);
    setSlideshow(true);
  }, []);
  useEffect(() => {
    if (!slideshow) return;
    const timer = setTimeout(() => {
      const next = currentIndex + 1;
      if (next >= slides.length) {
        setSlideshow(false);
        setChromeVisible(true);
        return;
      }
      void listRef.current?.scrollToIndex({ index: next, animated: true });
      setCurrentKey(slides[next].key);
      setCurrentIndex(next);
    }, SLIDESHOW_MS);
    return () => clearTimeout(timer);
  }, [slideshow, currentIndex, slides]);

  /* ---- render ---------------------------------------------------------- */

  const title = formatShortDate(timestamp, { locale: i18n.language }) || t("viewer.withoutTimestamp");
  const subtitle = [formatTime(timestamp, { locale: i18n.language }), summary?.search_location].filter(Boolean).join(" · ");
  const sheetOpen = detent !== "hidden";
  const sheetLift = sheetOpen ? Math.round((insets.top + TOP_BAR_HEIGHT + height * (1 - PEEK_FRACTION)) / 2 - height / 2) : 0;
  const pagerStyle = useAnimatedStyle(
    () => ({ transform: [{ translateY: withTiming(sheetLift, { duration: 220 }) }] }),
    [sheetLift]
  );

  // A server row gets the full bar; a camera-roll-only item can still be shared.
  const actionBar: ViewerActionBarProps | null = flags
    ? {
        mode: "remote",
        isFavorite: flags.is_favorite === 1,
        inTrashcan: flags.in_trashcan === 1,
        hasLocalCopy: !!current?.local_uri,
        isOnline,
        bottomInset: insets.bottom,
        onShare: share,
        onToggleFavorite: toggleFavorite,
        onEdit: current?.type === "video" ? () => setDetent("full") : () => setEditOpen(true),
        onToggleTrash: toggleTrash,
        onMore: () => setMoreOpen(true),
      }
    : current?.local_uri
      ? { mode: "local", isOnline, bottomInset: insets.bottom, onShare: share }
      : null;

  const renderSlide = useCallback(
    ({ item }: { item: ViewerSlide }) => {
      const active = item.key === current?.key;
      const toggleChrome = () => {
        setSlideshow(false);
        setChromeVisible((v) => !v);
      };

      if (item.type === "video" && item.image_hash && !item.local_uri) {
        return (
          <VideoSlide
            testID={`viewer-video-${item.image_hash}`}
            uri={videoUrl(base, item.image_hash)}
            posterUri={bigThumbnailUrl(base, item.image_hash)}
            headers={headers}
            width={width}
            height={height}
            active={active}
            onTap={toggleChrome}
          />
        );
      }

      const source = slideSource(item, active, zoomedOnce, detail.detail);
      // Only the load of an original the user zoomed in for feeds the chip.
      const zoomOriginal = source.kind === "original" && source.zoom;
      const face =
        active && highlightedFace != null
          ? detail.detail?.people?.find((p) => p.face_id === highlightedFace)
          : undefined;
      const motionHere = active && isMotion && isOnline;
      const clip = motionHere && motion.playing && item.image_hash;
      const textHere = active && liveText && hasOcr && !clip && item.image_hash;

      return (
        <ZoomableImage
          testID={`viewer-image-${item.image_hash ?? item.key}`}
          width={width}
          height={height}
          onTap={toggleChrome}
          source={sourceFor(item, base, headers, source, attempt, versions)}
          placeholder={placeholderFor(item, base, headers, source, versions)}
          onZoomChange={active ? (zoomed) => onZoomChange(item.key, zoomed) : undefined}
          onProgress={zoomOriginal ? (event) => onProgress(item.key, event) : undefined}
          onLoad={zoomOriginal ? (event) => onLoad(item.key, event) : undefined}
          onError={zoomOriginal ? () => onError(item.key) : undefined}
          onLongPress={motionHere ? motion.hold : undefined}
          onPressOut={motionHere ? motion.release : undefined}
          overlayInteractive={!!textHere}
          overlay={
            <>
              {face && item.image_hash ? (
                <FaceOverlay
                  testID="viewer-face-overlay"
                  location={face.location}
                  faceSpace={{
                    uri: withVersion(bigThumbnailUrl(base, item.image_hash), versions[item.image_hash]),
                    headers,
                  }}
                  boxWidth={width}
                  boxHeight={height}
                />
              ) : null}
              {clip ? (
                <MotionPhotoClip
                  uri={embeddedMediaUrl(base, clip)}
                  headers={headers}
                  width={width}
                  height={height}
                  onEnd={motion.stop}
                  onError={motionFailed}
                />
              ) : null}
              {textHere ? (
                <OcrOverlay
                  blocks={ocrBlocks}
                  textSpace={{ uri: withVersion(bigThumbnailUrl(base, textHere), versions[textHere]), headers }}
                  boxWidth={width}
                  boxHeight={height}
                  onCopy={(text) => void copyText(text)}
                />
              ) : null}
            </>
          }
        />
      );
    },
    [
      current?.key,
      base,
      headers,
      width,
      height,
      highlightedFace,
      detail.detail,
      versions,
      zoomedOnce,
      attempt,
      onZoomChange,
      onProgress,
      onLoad,
      onError,
      isMotion,
      isOnline,
      motion.playing,
      motion.hold,
      motion.release,
      motion.stop,
      motionFailed,
      liveText,
      hasOcr,
      ocrBlocks,
      copyText,
    ]
  );

  const topActions = (
    <>
      {isMotion ? (
        <ChromeButton
          testID="viewer-motion"
          icon="motion"
          label={motion.playing ? t("viewer.motionStop") : t("viewer.motionPlay")}
          active={motion.playing}
          disabled={!isOnline}
          onPress={motion.toggle}
        />
      ) : null}
      {hasOcr ? (
        <ChromeButton
          testID="viewer-live-text"
          icon="liveText"
          label={liveText ? t("viewer.liveTextOff") : t("viewer.liveText")}
          active={liveText}
          onPress={() => setLiveText((on) => !on)}
        />
      ) : null}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <StatusBar style="light" />
      <Animated.View testID="viewer-pager-lift" style={[{ flex: 1 }, pagerStyle]}>
      <FlashList
        ref={listRef}
        key={slides.length > 1 ? "window" : "seed"}
        testID="viewer-pager"
        data={slides}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        // Read once, at FlashList's first layout. If the window has landed by
        // then (the common case) the pager opens on the tapped photo with no
        // scroll at all; if not, the layout effect above re-anchors it.
        initialScrollIndex={restoreIndex ?? currentIndex}
        keyExtractor={(s) => s.key}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={PAGER_VIEWABILITY}
        onContentSizeChange={(contentWidth) => {
          const anchor = pendingAnchor.current;
          if (anchor == null || contentWidth < (anchor + 1) * width) return;
          pendingAnchor.current = null;
          void listRef.current?.scrollToOffset({ offset: anchor * width, animated: false });
        }}
        renderItem={renderSlide}
      />
      </Animated.View>

      <ViewerChromeLayer
        chromeVisible={chromeVisible}
        sheetOpen={sheetOpen}
        title={sheetOpen ? "" : title}
        subtitle={sheetOpen ? null : subtitle || null}
        insets={insets}
        slides={slides}
        activeKey={current?.key}
        serverAddress={base}
        headers={headers}
        thumbnailVersions={versions}
        actionBar={actionBar}
        topActions={topActions}
        zoom={{
          source: current ? slideSource(current, true, zoomedOnce, detail.detail) : null,
          load: zoom.load,
          zoomed: zoom.zoomed,
          onRetry: () => current && zoom.retry(current.key),
        }}
        onClose={() => goBackOr(router, "/(tabs)/photos")}
        onToggleInfo={() => setDetent(sheetOpen ? "hidden" : "peek")}
        onSelectSlide={(index) => {
          void listRef.current?.scrollToIndex({ index, animated: true });
          setCurrentKey(slides[index].key);
          setCurrentIndex(index);
        }}
      />

      {chromeVisible && liveText && hasOcr && !sheetOpen ? (
        <LiveTextBar top={insets.top + 60} onShowAll={() => setOcrSheetOpen(true)} />
      ) : null}

      <ThemeOverride value={viewerSheetTheme}>
      <PhotoInfoSheet
        detent={detent}
        onDetentChange={setDetent}
        summary={summary}
        local={local}
        detail={detail.detail}
        detailLoading={detail.isLoading}
        fromCache={detail.fromCache}
        albums={albums}
        serverAddress={base}
        headers={headers}
        isOnline={isOnline}
        mapsDisabled={mapsDisabled}
        onSaveCaption={saveCaption}
        ownsPhoto={ownsPhoto}
        captionSuggest={
          captioningAvailable && ownsPhoto && hash
            ? { onPress: () => generateCaption.mutate(hash), pending: generateCaption.isPending }
            : undefined
        }
        onEditTimestamp={() => setEditingTimestamp(true)}
        onEditLocation={() => setEditingLocation(true)}
        tags={tags}
        onEditTags={() => setEditingTags(true)}
        onOpenTag={(tagId) => router.push(`/(tabs)/albums/tags/${tagId}`)}
        onAddToAlbum={() => setPickingAlbum(true)}
        onRemoveFromAlbum={removeFromAlbum}
        onOpenAlbum={openAlbum}
        onRenamePerson={setRenamingPerson}
        onReassignFace={setReassigningFace}
        onRemoveFace={removeFace}
        onOpenPerson={openPerson}
        onReviewFaces={() => router.push("/profile/faces")}
        onHighlightFace={setHighlightedFace}
        highlightedFace={highlightedFace}
        onSearch={(term) => router.push(`/(tabs)/search?q=${encodeURIComponent(term)}`)}
        onOpenPhoto={openPhoto}
        canEditStacks={userId != null && detail.detail?.owner.id === userId}
        stackBusy={stackActions.busy}
        onOpenStack={(stackId) => router.push({ pathname: "/albums/stacks/[id]", params: { id: stackId } })}
        onSetStackCover={(target) => stackActions.setPrimary.mutate(target)}
        onRemoveFromStack={(target) => stackActions.remove.mutate(target)}
        albumThread={
          threadAlbumId !== null && summary && albums.some((a) => a.kind === "user" && a.id === threadAlbumId)
            ? { albumId: threadAlbumId, photoId: summary.id }
            : null
        }
      />

      <TimestampPickerModal
        visible={editingTimestamp}
        value={timestamp}
        locale={i18n.language}
        onSave={(date) => {
          setEditingTimestamp(false);
          if (hash) void edits.saveTimestamp(hash, date);
        }}
        onCancel={() => setEditingTimestamp(false)}
      />

      <LocationEditModal
        visible={editingLocation}
        hasLocation={summary?.latitude != null || detail.detail?.exif_gps_lat != null}
        onPick={(place) => {
          setEditingLocation(false);
          if (hash) void edits.setLocation(hash, place);
        }}
        onRemove={() => {
          setEditingLocation(false);
          if (hash) void edits.removeLocation(hash);
        }}
        onCancel={() => setEditingLocation(false)}
      />

      <OcrTextSheet
        visible={ocrSheetOpen}
        text={ocrText}
        onCopy={(text) => void copyText(text)}
        onClose={() => setOcrSheetOpen(false)}
      />

      <TagsEditModal visible={editingTags} photoId={summary?.id ?? null} onClose={() => setEditingTags(false)} />

      <TextPromptModal
        visible={renamingPerson !== null}
        title={t("mutations.renamePerson")}
        placeholder={t("mutations.personName")}
        initialValue={renamingPerson?.name ?? ""}
        submitLabel={t("common.save")}
        testID="viewer-rename-person-prompt"
        onSubmit={renamePerson}
        onCancel={() => setRenamingPerson(null)}
      />

      <AssignNameSheet
        visible={reassigningFace !== null}
        onAssign={reassignFace}
        onCancel={() => setReassigningFace(null)}
      />

      <AlbumPickerSheet
        visible={pickingAlbum}
        onPick={async (album) => {
          setPickingAlbum(false);
          if (hash) {
            const photoId = await remotePhotoIdByHash(db, hash);
            if (photoId) void mutations.addToAlbum(album.id, album.title, [photoId], [hash]);
          }
        }}
        onCreate={async (title_) => {
          setPickingAlbum(false);
          if (hash) {
            const photoId = await remotePhotoIdByHash(db, hash);
            void mutations.createAlbum(title_, photoId ? [photoId] : []);
          }
        }}
        onCancel={() => setPickingAlbum(false)}
      />

      {/* The menus draw over everything above, so they come last. */}
      {flags ? (
        <>
          <ViewerMoreSheet
            visible={moreOpen}
            onClose={() => setMoreOpen(false)}
            isOnline={isOnline}
            rating={flags.rating}
            hidden={flags.hidden === 1}
            archived={flags.archived === 1}
            isPublic={flags.is_public === 1}
            inTrashcan={flags.in_trashcan === 1}
            canSaveToDevice={!current?.local_uri}
            saveOptions={saveOptions(detail.detail)}
            onRate={rate}
            onSaveToDevice={() => {
              if (hash) void edits.saveToDevice(hash);
            }}
            onSaveVariant={(variant) => {
              if (hash) void saveVariant(variantUrl(base, hash, variant, detail.detail));
            }}
            onAddToAlbum={() => setPickingAlbum(true)}
            onToggleArchive={toggleArchive}
            onToggleHide={toggleHide}
            onTogglePublic={() => {
              if (hash) void edits.togglePublic(hash, flags.is_public === 0);
            }}
            onPhotoLink={
              summary && ownsPhoto
                ? () => {
                    setMoreOpen(false);
                    setLinkPhotoId(summary.id);
                  }
                : undefined
            }
            onDeletePermanently={deletePermanently}
            onFindSimilar={
              remoteId ? () => router.push(`/(tabs)/search?similar_to=${encodeURIComponent(remoteId)}`) : undefined
            }
            onSlideshow={slides.length > 1 ? startSlideshow : undefined}
          />
          <ViewerEditSheet
            visible={editOpen}
            onClose={() => setEditOpen(false)}
            isOnline={isOnline}
            canRotate={current?.type !== "video"}
            onRotateLeft={() => {
              if (hash) void edits.rotate(hash, "left");
            }}
            onRotateRight={() => {
              if (hash) void edits.rotate(hash, "right");
            }}
          />
          {linkPhotoId ? <PhotoLinkSheet photoId={linkPhotoId} onClose={() => setLinkPhotoId(null)} /> : null}
        </>
      ) : null}
      </ThemeOverride>
    </View>
  );
}

/**
 * Local-first image source: the camera-roll file when we have it (instant, no
 * network, and the only option for a photo not yet uploaded), the server's big
 * thumbnail otherwise.
 *
 * An `original` source (see `slideSource`) switches to the originals endpoint:
 * how an animated GIF actually animates (the big thumbnail is one frame), and
 * what a zoomed-in photo shows. Try again (`attempt`) changes the address, so
 * expo-image asks the server again instead of keeping the failure.
 */
function sourceFor(
  slide: ViewerSlide,
  base: string,
  headers: Record<string, string>,
  source: SlideSource,
  attempt: number,
  versions: Readonly<Record<string, number>>
) {
  if (slide.local_uri) return { uri: slide.local_uri };
  if (!slide.image_hash) return { uri: "" };
  const version = versions[slide.image_hash];
  if (source.kind !== "original") {
    return { uri: withVersion(bigThumbnailUrl(base, slide.image_hash), version), headers };
  }
  const retry = source.zoom && attempt > 0 ? `?retry=${attempt}` : "";
  return { uri: withVersion(`${photoUrl(base, slide.image_hash)}${retry}`, version), headers };
}

/**
 * The square grid thumbnail of a remote slide — the exact image the grid was
 * showing a moment ago, so expo-image serves it from cache immediately while the
 * big thumbnail loads. A camera-roll slide already renders from its own file and
 * has nothing to wait for.
 */
function placeholderFor(
  slide: ViewerSlide,
  base: string,
  headers: Record<string, string>,
  source: SlideSource,
  versions: Readonly<Record<string, number>>
) {
  if (slide.local_uri || !slide.image_hash) return undefined;
  const version = versions[slide.image_hash];
  // Zoomed into the original: the big thumbnail that was on screen stays until
  // the original has loaded, so nothing goes soft or blank in between.
  if (source.kind === "original" && source.zoom) {
    return { uri: withVersion(bigThumbnailUrl(base, slide.image_hash), version), headers };
  }
  return { uri: withVersion(squareThumbnailUrl(base, slide.image_hash), version), headers };
}
