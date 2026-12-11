import type { Photo } from "@librephotos/api-client/core";
import { IconAlertTriangle, IconCalendar, IconCamera, IconMovie, IconPhoto } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { clientFor } from "../edits/serverSync";
import type { EditControls } from "../edits/useEditable";
import { useAppSettings } from "../edits/settings";
import { cameraName, formatBytes, formatDateParts, formatLatLon, formatMegapixels } from "../lib/format";
import { ServerOnlyRow } from "../library/RemoteSection";
import { thingsOf } from "../library/serverApi";
import { Badge } from "../ui/Display";
import { DetailRow, Panel, Section } from "../ui/Panel";
import { loadServerPhoto, serverPhotoName, useServerPhoto } from "../viewer/serverPhoto";
import type { ServerEntry } from "../viewer/source";
import { CaptionSection, DateEditor, InlineEdit, KeywordsSection, RatingStars } from "./edit/EditFields";
import { AlbumsSection, LocationSection, PeopleSection } from "./edit/PlaceAndServer";
import { CopyButton, Skeleton } from "./InfoPanel";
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

function Details({ photo, name, edits }: { photo: Photo; name: string; edits: EditControls }) {
  const [settings] = useAppSettings();
  const [editingDate, setEditingDate] = useState(false);
  const value = edits.value;
  const takenAt = value ? value.takenAt : photo.exif_timestamp ? photo.exif_timestamp.slice(0, 19) : null;
  const taken = takenAt ? formatDateParts(takenAt) : null;
  const size =
    photo.width && photo.height
      ? [`${photo.width.toLocaleString()} × ${photo.height.toLocaleString()}`, formatMegapixels(photo.width, photo.height)]
      : [];
  const camera = cameraName(null, photo.camera);
  const chips = exposureChips(photo);
  const lat = photo.exif_gps_lat;
  const lon = photo.exif_gps_lon;
  const format = formatLabel(photo.original_mime_type);
  return (
    <Section title="Details">
      <DetailRow
        icon={IconCalendar}
        label="Date taken"
        title={
          value && !editingDate ? (
            <InlineEdit label="Edit date taken" onEdit={() => setEditingDate(true)}>
              <span data-testid="date-taken">{taken?.date ?? "No date"}</span>
            </InlineEdit>
          ) : (
            <span data-testid="date-taken">{taken?.date ?? "No date"}</span>
          )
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
        label="File"
        title={<span className="info-file-name">{name}</span>}
        sub={[
          <span className="dot-list">
            {[...size, photo.size > 0 ? formatBytes(photo.size) : null]
              .filter((part): part is string => part !== null)
              .map(part => (
                <span key={part}>{part}</span>
              ))}
          </span>,
          <span className="dot-list">
            {format && <span>{format}</span>}
            <span>{photo.video ? "Video" : "Photo"}</span>
          </span>,
        ]}
      />
      {(camera || photo.lens || chips.length > 0) && (
        <DetailRow icon={IconCamera} label="Camera" title={camera ?? "Camera"} sub={[photo.lens]}>
          {chips.length > 0 && (
            <ul className="chip-strip" aria-label="Exposure">
              {chips.map(c => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </DetailRow>
      )}
      {lat !== null && lon !== null && (
        <LocationSection
          lat={lat}
          lon={lon}
          place={photo.search_location}
          onlineMaps={settings.onlineMaps}
          copyButton={<CopyButton text={formatLatLon(lat, lon)} label="Copy coordinates" />}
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
}: {
  file: ServerEntry;
  edits: EditControls;
  onClose(): void;
  notify(text: string, tone?: "error"): void;
}) {
  const state = useServerPhoto(file);
  const { server, userId } = file.server;
  const api = useMemo(() => clientFor({ server, userId }), [server, userId]);
  const value = edits.value;
  const data = state.status === "ready" ? state.data : null;
  const photo = data?.photo ?? null;
  const userCaption = photo?.captions_json?.user_caption;
  const caption = typeof userCaption === "string" ? userCaption : "";
  const things = photo ? thingsOf(photo.captions_json ?? {}) : [];
  return (
    <Panel title="Info" label="Photo info" onClose={onClose} closeLabel="Close info (I)" className="info-panel lp-dark">
      {state.status === "loading" && <Skeleton />}
      {state.status === "error" && (
        <div className="info-error" role="alert">
          <IconAlertTriangle size={20} stroke={1.5} aria-hidden="true" />
          <div>
            <div className="detail-title">Couldn't load the photo's details</div>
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
              <Section title="Caption">
                <p className="edit-caption" data-testid="caption-text">
                  {caption}
                </p>
              </Section>
            )
          )}
          <PeopleSection photo={photo} />
          {value && (
            <Section title="Rating">
              <RatingStars rating={value.rating} onRate={edits.setRating} />
            </Section>
          )}
          <Details photo={photo} name={serverPhotoName(photo, file.name)} edits={edits} />
          {value && (
            <KeywordsSection key={file.path} title="Tags" keywords={value.keywords} onSave={keywords => void edits.save({ keywords })} />
          )}
          {things.length > 0 && (
            <Section title="Things">
              <div className="lp-remote-tags" aria-label="Things LibrePhotos found">
                {things.slice(0, 16).map(t => (
                  <Badge key={t} tone="gray">
                    {t}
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
              onChanged={() => void loadServerPhoto(file)}
              notify={notify}
            />
          )}
          <ServerOnlyRow
            favourite={value ? value.favorite : false}
            trashedAt={photo.in_trashcan ? (photo.trashed_at ?? null) : undefined}
          />
        </>
      )}
    </Panel>
  );
}
