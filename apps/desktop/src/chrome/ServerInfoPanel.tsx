import type { Photo } from "@librephotos/api-client/core";
import { IconAlertTriangle, IconCalendar, IconCamera, IconMovie, IconPhoto } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { clientFor } from "../edits/serverSync";
import type { EditControls } from "../edits/useEditable";
import { useAppSettings } from "../edits/settings";
import { useT } from "../i18n";
import { cameraName, formatBytes, formatDateParts, formatLatLon, formatMegapixels, formatNumber, formatVideoCodec } from "../lib/format";
import { ServerOnlyRow } from "../library/RemoteSection";
import { thingsOf } from "../library/serverApi";
import { formatVideoTime } from "../library/viewOptions";
import { Badge } from "../ui/Display";
import { DetailRow, Panel, Section } from "../ui/Panel";
import { clearFaceHover, faceHoverOf } from "../viewer/faceHover";
import { ownsPhoto } from "../viewer/serverActions";
import { loadServerPhoto, serverPhotoName, useServerPhoto } from "../viewer/serverPhoto";
import type { ServerEntry, ViewerSource } from "../viewer/source";
import { CaptionSection, DateEditor, InlineEdit, KeywordsSection, RatingStars } from "./edit/EditFields";
import { AlbumsSection, LocationSection, PeopleSection } from "./edit/PlaceAndServer";
import { CopyButton, Skeleton } from "./InfoPanel";
import type { Notify } from "./Overlays";
import { LocationPicker } from "./server/LocationPicker";
import { CategoryMenu, DuplicatesRow, FileFormats, SimilarSection, StackSection } from "./server/Sections";
import { WhyThisDate } from "./server/WhyThisDate";
import "./InfoPanel.css";

const MIME_LABEL: Record<string, string> = {
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/webp": "WebP",
  "image/avif": "AVIF",
  "image/gif": "GIF",
  "image/heic": "HEIC",
  "image/heif": "HEIF",
  "image/tiff": "TIFF",
  "image/jxl": "JPEG XL",
  "image/x-dcraw": "RAW",
};

export function formatLabel(mime: string | null | undefined): string | null {
  if (!mime) return null;
  return MIME_LABEL[mime] ?? (mime.split("/")[1]?.toUpperCase() || null);
}

export function exposureChips(photo: Pick<Photo, "iso" | "focal_length" | "fstop" | "shutter_speed">): string[] {
  return [
    photo.iso !== null ? `ISO ${photo.iso}` : null,
    photo.focal_length !== null ? `${Math.round(photo.focal_length)} mm` : null,
    photo.fstop !== null ? `f/${photo.fstop}` : null,
    photo.shutter_speed ? `${photo.shutter_speed} s` : null,
  ].filter((c): c is string => c !== null);
}

function Details({ file, photo, name, edits, notify }: { file: ServerEntry; photo: Photo; name: string; edits: EditControls; notify: Notify }) {
  const t = useT();
  const [settings] = useAppSettings();
  const [editingDate, setEditingDate] = useState(false);
  const [picking, setPicking] = useState(false);
  const owner = ownsPhoto(file, photo);
  const value = edits.value;
  const takenAt = value ? value.takenAt : photo.exif_timestamp ? photo.exif_timestamp.slice(0, 19) : null;
  const taken = takenAt ? formatDateParts(takenAt) : null;
  const size =
    photo.width && photo.height
      ? [
          `${formatNumber(photo.width)} × ${formatNumber(photo.height)}`,
          ...(photo.video ? [] : [formatMegapixels(photo.width, photo.height)]),
        ]
      : [];
  const seconds = Number(photo.video_length ?? 0);
  const playback = photo.video ? [seconds > 0 ? formatVideoTime(seconds * 1000) : null, formatVideoCodec(photo.video_codec)] : [];
  const camera = cameraName(null, photo.camera);
  const chips = exposureChips(photo);
  const lat = photo.exif_gps_lat;
  const lon = photo.exif_gps_lon;
  const format = formatLabel(photo.original_mime_type);
  return (
    <Section title={t("lightbox.sidebar.details")}>
      <DetailRow
        icon={IconCalendar}
        label={t("albumsort.datetaken")}
        title={
          <span className="inline-edit">
            {value && !editingDate ? (
              <InlineEdit label={t("info.editDate")} onEdit={() => setEditingDate(true)}>
                <span data-testid="date-taken">{taken?.date ?? t("info.noDate")}</span>
              </InlineEdit>
            ) : (
              <span data-testid="date-taken">{taken?.date ?? t("info.noDate")}</span>
            )}
            <WhyThisDate file={file} photo={photo} />
          </span>
        }
        sub={[taken?.detail]}
      >
        {value && editingDate && (
          <DateEditor
            takenAt={takenAt}
            onCancel={() => setEditingDate(false)}
            onSave={next => {
              setEditingDate(false);
              void edits.save({ takenAt: next });
            }}
          />
        )}
      </DetailRow>
      <DetailRow
        icon={photo.video ? IconMovie : IconPhoto}
        label={t("photopage.file.title")}
        title={<span className="info-file-name">{name}</span>}
        sub={[
          <span className="dot-list">
            {[...size, ...playback, photo.size > 0 ? formatBytes(photo.size) : null]
              .filter((part): part is string => part !== null)
              .map(part => (
                <span key={part}>{part}</span>
              ))}
          </span>,
          <span className="dot-list">
            {format && <span>{format}</span>}
            {owner && (!photo.video || photo.is_screenshot || photo.is_document) ? (
              <CategoryMenu file={file} photo={photo} notify={notify} />
            ) : (
              <span>{photo.video ? t("phototile.video") : t("phototile.photo")}</span>
            )}
          </span>,
        ]}
      >
        <FileFormats photo={photo} />
      </DetailRow>
      {(camera || photo.lens || chips.length > 0) && (
        <DetailRow icon={IconCamera} label={t("photopage.camera.title")} title={camera ?? t("photopage.camera.title")} sub={[photo.lens]}>
          {chips.length > 0 && (
            <ul className="chip-strip" aria-label={t("searchfilter.section.exposure")}>
              {chips.map(c => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </DetailRow>
      )}
      {((lat !== null && lon !== null) || owner) && (
        <LocationSection
          lat={lat}
          lon={lon}
          place={photo.search_location}
          onlineMaps={settings.onlineMaps}
          copyButton={lat !== null && lon !== null && <CopyButton text={formatLatLon(lat, lon)} label={t("exif.copycoordinates")} />}
          onEdit={owner ? () => setPicking(true) : undefined}
        />
      )}
      <DuplicatesRow photo={photo} />
      {picking && (
        <LocationPicker
          file={file}
          initial={lat !== null && lon !== null ? { lat, lon } : null}
          initialPlace={photo.search_location}
          onlineMaps={settings.onlineMaps}
          fileKeepsPosition={false}
          onClose={() => setPicking(false)}
          notify={notify}
        />
      )}
    </Section>
  );
}

export function ServerInfoPanel({
  file,
  edits,
  onClose,
  notify,
  onOpen,
}: {
  file: ServerEntry;
  edits: EditControls;
  onClose(): void;
  notify: Notify;
  onOpen(source: ViewerSource): void;
}) {
  const t = useT();
  const state = useServerPhoto(file);
  const { server, userId } = file.server;
  const api = useMemo(() => clientFor({ server, userId }), [server, userId]);
  const value = edits.value;
  const data = state.status === "ready" ? state.data : null;
  const photo = data?.photo ?? null;
  const userCaption = photo?.captions_json?.user_caption;
  const caption = typeof userCaption === "string" ? userCaption : "";
  const things = photo ? thingsOf(photo.captions_json ?? {}) : [];
  useEffect(() => () => clearFaceHover(file.path), [file.path]);
  return (
    <Panel title={t("lightbox.sidebar.info")} label={t("info.photoInfo")} onClose={onClose} closeLabel={t("info.close")} className="info-panel lp-dark">
      {state.status === "loading" && <Skeleton />}
      {state.status === "error" && (
        <div className="info-error" role="alert">
          <IconAlertTriangle size={20} stroke={1.5} aria-hidden="true" />
          <div>
            <div className="detail-title">{t("info.detailsFailed")}</div>
            <div className="detail-sub">{state.error}</div>
          </div>
        </div>
      )}
      {photo && data && (
        <>
          {value ? (
            <CaptionSection key={file.path} caption={value.caption} onSave={next => void edits.save({ caption: next })} />
          ) : (
            caption !== "" && (
              <Section title={t("lightbox.sidebar.caption")}>
                <p className="edit-caption" data-testid="caption-text">
                  {caption}
                </p>
              </Section>
            )
          )}
          <PeopleSection photo={photo} onFace={faceHoverOf(file.path, file, photo, false)} />
          {value && (
            <Section title={t("photopage.tiles.rating")}>
              <RatingStars rating={value.rating} onRate={edits.setRating} />
            </Section>
          )}
          <Details file={file} photo={photo} name={serverPhotoName(photo, file.name)} edits={edits} notify={notify} />
          <StackSection file={file} photo={photo} onOpen={onOpen} />
          {value && (
            <KeywordsSection key={file.path} kind="tags" keywords={value.keywords} onSave={keywords => void edits.save({ keywords })} />
          )}
          {things.length > 0 && (
            <Section title={t("sidemenu.things")}>
              <div className="lp-remote-tags" aria-label={t("info.thingsFound")}>
                {things.slice(0, 16).map(thing => (
                  <Badge key={thing} tone="gray">
                    {thing}
                  </Badge>
                ))}
              </div>
            </Section>
          )}
          {(value || (data.albums && data.albums.length > 0)) && (
            <AlbumsSection
              photo={photo}
              albums={data.albums}
              api={value ? api : null}
              local={null}
              onChanged={() => void loadServerPhoto(file)}
              notify={notify}
            />
          )}
          <SimilarSection file={file} photo={photo} onOpen={onOpen} />
          <ServerOnlyRow
            favourite={value ? value.favorite : false}
            trashedAt={photo.in_trashcan ? (photo.trashed_at ?? null) : undefined}
          />
        </>
      )}
    </Panel>
  );
}
