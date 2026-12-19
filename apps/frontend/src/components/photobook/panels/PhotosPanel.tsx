import { Center, Select, Text, TextInput } from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetchUserAlbumsQuery } from "../../../api_client/albums/hooks/useFetchUserAlbumsQuery";
import { ErrorState } from "../../common/ErrorState";
import { PageLoader } from "../../common/PageLoader";
import { Segmented } from "../../common/Segmented";
import { useDebounced } from "../../videoeditor/browser/useDebounced";
import { setPhoto } from "../document/photos";
import { useBook } from "../editor/EditorContext";
import { frameToFill, targetPageOf } from "../toolbar/selected";
import { useBookView } from "../workspace/BookViewContext";
import { PanelFrame } from "./PanelFrame";
import classes from "./Panels.module.css";
import {
  albumSource,
  filtered,
  lowResolutionPhotos,
  type PhotoFilter,
  type PhotoSourceId,
  type SourcePhoto,
} from "./photoSource";
import { PhotoTile } from "./PhotoTile";
import { usePhotoSourceChoice } from "./sourceStore";
import { usePhotoSource } from "./usePhotoSource";

const PAGE = 60;

function SourceSelect({
  source,
  onSource,
}: Readonly<{ source: PhotoSourceId; onSource: (id: PhotoSourceId) => void }>) {
  const { t } = useTranslation();
  const albums = useFetchUserAlbumsQuery();
  const data: ReadonlyArray<{ value: PhotoSourceId; label: string }> = [
    { value: "library", label: t("photoBookEditor.panels.library") },
    { value: "book", label: t("photoBookEditor.panels.inThisBook") },
    ...(albums.data ?? []).map(album => ({ value: albumSource(album.id), label: album.title })),
  ];
  const missing = albums.isSuccess && !data.some(option => option.value === source);
  useEffect(() => {
    if (missing) onSource("book");
  }, [missing, onSource]);
  return (
    <Select
      size="xs"
      w={168}
      allowDeselect={false}
      searchable={data.length > 8}
      aria-label={t("photoBookEditor.panels.source")}
      value={source}
      data={[...data]}
      onChange={value => {
        const found = data.find(option => option.value === value);
        if (found !== undefined) onSource(found.value);
      }}
      comboboxProps={{ withinPortal: true }}
    />
  );
}

function usePick() {
  const editor = useBook();
  const view = useBookView();
  return useCallback(
    async (photo: SourcePhoto) => {
      const frame = frameToFill(editor.document, editor.selection);
      if (frame !== null) {
        const known = await editor.addPhotos([photo.id]);
        editor.commands.change(document => setPhoto(document, frame, photo.id, known[photo.id]));
        view.setTool("select");
      } else {
        const pageId = targetPageOf(editor.document, editor.selection, view.targetPage);
        if (pageId !== null) await editor.addPhotosToPage(pageId, [photo.id]);
      }
      if (view.layout === "phone") view.openPanel(null);
    },
    [editor, view]
  );
}

function PhotoGrid({ photos }: Readonly<{ photos: readonly SourcePhoto[] }>) {
  const { t } = useTranslation();
  const editor = useBook();
  const pick = usePick();
  const [limit, setLimit] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);
  const used = useMemo(() => new Set(editor.usedPhotoIds), [editor.usedPhotoIds]);
  const low = useMemo(() => lowResolutionPhotos(editor.document, editor.photos), [editor.document, editor.photos]);
  useEffect(() => setLimit(PAGE), [photos]);
  useEffect(() => {
    const element = sentinel.current;
    if (element === null) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setLimit(current => current + PAGE);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [photos, limit]);
  const onPick = useCallback((photo: SourcePhoto) => void pick(photo), [pick]);
  if (photos.length === 0) {
    return (
      <Center className={classes.message}>
        <Text size="sm" c="dimmed">
          {t("photoBookEditor.panels.noPhotos")}
        </Text>
      </Center>
    );
  }
  return (
    <div className={classes.photos}>
      {photos.slice(0, limit).map(photo => (
        <PhotoTile
          key={photo.id}
          photo={photo}
          used={used.has(photo.id)}
          lowResolution={low.has(photo.id)}
          onPick={onPick}
        />
      ))}
      {limit < photos.length && <div ref={sentinel} className={classes.sentinel} />}
    </div>
  );
}

export function PhotosPanel() {
  const { t } = useTranslation();
  const editor = useBook();
  const [source, setSource] = usePhotoSourceChoice(editor.bookId, editor.usedPhotoIds.length === 0);
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<PhotoFilter>("all");
  const search = useDebounced(term, 300);
  const state = usePhotoSource(source, search);
  const used = useMemo(() => new Set(editor.usedPhotoIds), [editor.usedPhotoIds]);
  const unused = useMemo(() => filtered(state.photos, used, "unused"), [state.photos, used]);
  const shown = filter === "all" ? state.photos : unused;
  return (
    <PanelFrame
      title={t("photoBookEditor.panels.photos")}
      action={<SourceSelect source={source} onSource={setSource} />}
    >
      <div className={classes.stack}>
        {source === "library" && (
          <TextInput
            size="sm"
            radius="md"
            leftSection={<IconSearch size={16} />}
            placeholder={t("photoBookEditor.panels.search")}
            aria-label={t("photoBookEditor.panels.search")}
            value={term}
            onChange={event => setTerm(event.currentTarget.value)}
            onKeyDown={event => event.stopPropagation()}
          />
        )}
        {source !== "book" && (
          <div className={classes.segments}>
            <Segmented<PhotoFilter>
              value={filter}
              aria-label={t("photoBookEditor.panels.show")}
              onChange={setFilter}
              segments={[
                {
                  value: "all",
                  label: t("photoBookEditor.panels.all"),
                  count: state.loading ? null : state.photos.length,
                },
                {
                  value: "unused",
                  label: t("photoBookEditor.panels.unused"),
                  count: state.loading ? null : unused.length,
                },
              ]}
            />
          </div>
        )}
      </div>
      {state.loading ? (
        <PageLoader />
      ) : state.failed ? (
        <Center className={classes.message}>
          <ErrorState compact failure={{ onRetry: state.retry, retrying: false }} />
        </Center>
      ) : (
        <PhotoGrid photos={source === "book" ? state.photos : shown} />
      )}
    </PanelFrame>
  );
}
