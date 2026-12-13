import {
  IconAlertTriangle,
  IconCalendar,
  IconCamera,
  IconCheck,
  IconClockEdit,
  IconCopy,
  IconDeviceFloppy,
  IconFolder,
  IconMovie,
  IconPhoto,
  IconPhotoEdit,
} from "@tabler/icons-react";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import type { FileEntry, FileKind, ImageInfo, LatLon, PictureEdit } from "../ipc";
import type { Photo } from "@librephotos/api-client/core";
import { useServerDetails } from "../edits/serverDetails";
import { targetFor, type MetadataTarget } from "../edits/metadataTarget";
import { TARGET_LABEL, useAppSettings, VIDEO_SIDECAR_LABEL } from "../edits/settings";
import type { EditableState } from "../edits/useEditable";
import {
  baseName,
  cameraName,
  folderOf,
  formatBytes,
  formatDateParts,
  formatLatLon,
  formatMegapixels,
  formatNumber,
  formatVideoCodec,
  pathParts,
} from "../lib/format";
import { useImageInfo } from "../lib/infoCache";
import { exifLabel, exifValue } from "../lib/exifText";
import { useT } from "../i18n";
import { useLibraryStatus } from "../library/hooks";
import { RemoteSection } from "../library/RemoteSection";
import { DetailRow, Panel, Section } from "../ui/Panel";
import { CaptionSection, DateEditor, InlineEdit, KeywordsSection, RatingStars } from "./edit/EditFields";
import { client, serverUrl, signedInUser } from "../server/session";
import { clearFaceHover, faceHoverOf } from "../viewer/faceHover";
import { linkedServerEntry, ownsPhoto } from "../viewer/serverActions";
import { useLibraryPlaceOf } from "../library/hooks";
import { formatVideoTime } from "../library/viewOptions";
import { LocalLocationPicker } from "./edit/LocalLocationPicker";
import { useServerPhoto } from "../viewer/serverPhoto";
import type { ViewerSource } from "../viewer/source";
import type { Notify } from "./Overlays";
import { LocationPicker } from "./server/LocationPicker";
import { CategoryMenu, SimilarSection, StackSection } from "./server/Sections";
import { useLocalOrganize } from "../organize/data";
import { LocalDuplicatesRow, LocalFormats, LocalStackSection } from "../organize/LocalSections";
import { AlbumsSection, LocationSection, PeopleSection } from "./edit/PlaceAndServer";
import { LocalSimilarSection, LocalThingsSection } from "../smart/LocalSmartSections";
import "./InfoPanel.css";

const KIND_LABEL = { image: "phototile.photo", raw: "info.rawPhoto", video: "phototile.video" } as const satisfies Record<FileKind, string>;

export function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setDone(false), 1500);
    return () => window.clearTimeout(timer);
  }, [done]);
  const I = done ? IconCheck : IconCopy;
  return (
    <button
      type="button"
      className="copy-btn"
      aria-label={label}
      data-tip={done ? t("exif.coordinatescopied") : label}
      data-tip-end=""
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => setDone(true),
          () => undefined,
        );
      }}
    >
      <I size={14} stroke={1.75} aria-hidden="true" />
    </button>
  );
}

type DetailsProps = {
  info: ImageInfo;
  kind: FileKind;
  takenAt: string | null;
  onDate: ((takenAt: string) => void) | null;
  onlineMaps: boolean;
  place: string | null;
  target: MetadataTarget;
  category: ReactNode;
  onEditLocation: (() => void) | undefined;
  serverGps: { lat: number; lon: number } | null;
  edit: PictureEdit | null;
  formats?: ReactNode;
  duplicates?: ReactNode;
};

function savedIn(info: ImageInfo, target: MetadataTarget, t: ReturnType<typeof useT>): string {
  if (target === "app") return t("info.savedInApp");
  if (target === "file") return info.writableInFile ? t("info.savedInside", { name: info.name }) : t("info.savedNotPossible", { format: info.format });
  return info.sidecar ? baseName(info.sidecar) : t("info.savedNewSidecar", { name: `${info.name}.xmp` });
}

function localIso(ms: number): string {
  return new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
}

function Details({ info, kind, takenAt, onDate, onlineMaps, place, target, category, onEditLocation, serverGps, edit, formats, duplicates }: DetailsProps) {
  const t = useT();
  const gps = info.gps ?? serverGps;
  const [editingDate, setEditingDate] = useState(false);
  const camera = cameraName(info.cameraMake, info.cameraModel);
  const chips = [info.iso !== null ? `ISO ${info.iso}` : null, info.focalLength, info.fNumber, info.exposure].filter(
    (c): c is string => c !== null && c !== "",
  );
  const taken = takenAt ? formatDateParts(takenAt) : formatDateParts(info.modifiedMs);
  const size =
    info.width !== null && info.height !== null
      ? [
          `${formatNumber(info.width)} × ${formatNumber(info.height)}`,
          ...(kind === "video" ? [] : [formatMegapixels(info.width, info.height)]),
        ]
      : [];
  const playback = [info.durationMs === null ? null : formatVideoTime(info.durationMs), formatVideoCodec(info.videoCodec)].filter(
    (part): part is string => part !== null,
  );
  const folder = folderOf(info.path);
  return (
    <>
      <Section title={t("lightbox.sidebar.details")}>
        <DetailRow
          icon={takenAt ? IconCalendar : IconClockEdit}
          label={takenAt ? t("albumsort.datetaken") : t("daterules.file_property_mtime")}
          title={
            onDate && !editingDate ? (
              <InlineEdit label={t("info.editDate")} onEdit={() => setEditingDate(true)}>
                <span data-testid="date-taken">{taken.date}</span>
              </InlineEdit>
            ) : (
              <span data-testid="date-taken">{taken.date}</span>
            )
          }
          sub={[taken.detail, !takenAt && t("info.modifiedHint")]}
        >
          {onDate && editingDate && (
            <DateEditor
              takenAt={takenAt ?? localIso(info.modifiedMs)}
              onCancel={() => setEditingDate(false)}
              onSave={value => {
                setEditingDate(false);
                onDate(value);
              }}
            />
          )}
        </DetailRow>
        <DetailRow
          icon={kind === "video" ? IconMovie : IconPhoto}
          label={t("photopage.file.title")}
          title={<span className="info-file-name">{info.name}</span>}
          sub={[
            <span className="dot-list">
              {[...size, ...playback, formatBytes(info.size)].map(part => (
                <span key={part}>{part}</span>
              ))}
            </span>,
            <span className="dot-list">
              <span>{info.format}</span>
              {category ?? <span>{t(KIND_LABEL[kind])}</span>}
            </span>,
          ]}
        >
          {formats}
        </DetailRow>
        {edit && (
          <DetailRow
            icon={IconPhotoEdit}
            label={t("info.editedHere")}
            title={<span data-testid="edited-here">{t("info.editedHere")}</span>}
            sub={[
              edit.width !== null && edit.height !== null && (edit.width !== info.width || edit.height !== info.height) && `${formatNumber(edit.width)} × ${formatNumber(edit.height)}`,
              t("info.editedHint"),
            ]}
          />
        )}
        {(camera || info.lens || chips.length > 0) && (
          <DetailRow icon={IconCamera} label={t("photopage.camera.title")} title={camera ?? t("photopage.camera.title")} sub={[info.lens]}>
            {chips.length > 0 && (
              <ul className="chip-strip" aria-label={t("searchfilter.section.exposure")}>
                {chips.map(c => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            )}
          </DetailRow>
        )}
        {(gps || onEditLocation) && (
          <LocationSection
            lat={gps?.lat ?? null}
            lon={gps?.lon ?? null}
            place={place}
            onlineMaps={onlineMaps}
            copyButton={gps && <CopyButton text={formatLatLon(gps.lat, gps.lon)} label={t("exif.copycoordinates")} />}
            onEdit={onEditLocation}
          />
        )}
        {duplicates}
        <DetailRow
          icon={IconFolder}
          label={t("folder")}
          title={baseName(folder)}
          sub={[
            <span className="info-path" title={folder}>
              {pathParts(folder).map((part, i) => (
                <Fragment key={i}>
                  {part}
                  <wbr />
                </Fragment>
              ))}
            </span>,
          ]}
        />
        <DetailRow
          icon={IconDeviceFloppy}
          label={t("info.editsSaved")}
          title={t(kind === "video" && target === "sidecar" ? VIDEO_SIDECAR_LABEL : TARGET_LABEL[target])}
          sub={[<span data-testid="saved-in">{savedIn(info, target, t)}</span>]}
        />
      </Section>
      {info.extra.length > 0 && (
        <Section title={t("stacks.filetype.metadata")}>
          <dl className="info-extra">
            {info.extra.map(([k, v], i) => (
              <div key={`${k}-${i}`} className="info-extra-row">
                <dt>{exifLabel(k)}</dt>
                <dd>{exifValue(k, v)}</dd>
              </div>
            ))}
          </dl>
        </Section>
      )}
    </>
  );
}

export function Skeleton() {
  const t = useT();
  return (
    <Section title={t("lightbox.sidebar.details")}>
      <div className="info-skeleton" aria-busy="true" aria-label={t("info.loading")}>
        {[55, 80, 65, 70].map((w, i) => (
          <div key={i} className="sk-row">
            <div className="skeleton sk-icon" />
            <div className="sk-lines">
              <div className="skeleton sk-line" style={{ width: `${w}%` }} />
              <div className="skeleton sk-line short" />
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

export function InfoPanel({
  file,
  onClose,
  editable,
  notify,
  onOpen,
}: {
  file: FileEntry;
  onClose(): void;
  editable: EditableState;
  notify: Notify;
  onOpen(source: ViewerSource): void;
}) {
  const t = useT();
  const state = useImageInfo(file, 120);
  const [details, reloadDetails, setDetails] = useServerDetails(file);
  const [settings] = useAppSettings();
  const photo: Photo | null = details.status === "ready" ? details.photo : null;
  const albums = details.status === "ready" ? details.albums : null;
  const editableValue = editable.value;
  const target = targetFor(file.kind, settings.metadataTarget);
  const remote = details.status === "ready" ? details.remote : null;
  const linkedHash = remote?.state === "present" ? (remote.imageHash ?? remote.photoId) : null;
  const linked = useMemo(
    () => linkedServerEntry(file, linkedHash, { server: serverUrl(), userId: signedInUser() }),
    [file, linkedHash],
  );
  const linkedState = useServerPhoto(linked);
  const linkedPhoto = linkedState.status === "ready" ? linkedState.data.photo : null;
  const owner = linked !== null && linkedPhoto !== null && ownsPhoto(linked, linkedPhoto);
  const [picking, setPicking] = useState(false);
  const libraryFile = useLibraryStatus(file.path)?.file ?? null;
  const organize = useLocalOrganize(file.server ? null : file.path);
  useEffect(() => () => clearFaceHover(file.path), [file.path]);
  useEffect(() => setPicking(false), [file.path]);
  const localPlace = useLibraryPlaceOf(file.server ? null : file.path);
  const cleared = editableValue !== null && editableValue.location === null && editableValue.appOnly.includes("location");
  const gps = editableValue ? editableValue.location : state.status === "ready" ? state.info.gps : null;
  const serverGps =
    !cleared && linkedPhoto && linkedPhoto.exif_gps_lat !== null && linkedPhoto.exif_gps_lon !== null
      ? { lat: linkedPhoto.exif_gps_lat, lon: linkedPhoto.exif_gps_lon }
      : null;
  const place = cleared ? null : (localPlace?.label ?? linkedPhoto?.search_location ?? photo?.search_location ?? null);
  const saveLocation = async (at: LatLon): Promise<boolean> => {
    const saved = await editable.save({ location: at });
    if (saved === null) return false;
    notify(t("toasts.setlocation", { count: 1 }));
    return true;
  };
  const removeLocation = async (): Promise<boolean> => {
    const saved = await editable.save({ location: null });
    if (saved === null) return false;
    notify(t("toasts.locationremoved"));
    return true;
  };
  return (
    <Panel title={t("lightbox.sidebar.info")} label={t("info.fileInfo")} onClose={onClose} closeLabel={t("lightbox.toolbar.hideInfoPanel")} className="info-panel lp-dark">
      {state.status === "loading" && <Skeleton />}
      {state.status === "error" && (
        <div className="info-error" role="alert">
          <IconAlertTriangle size={20} stroke={1.5} aria-hidden="true" />
          <div>
            <div className="detail-title">{t("info.readFailed")}</div>
            <div className="detail-sub">{state.error}</div>
          </div>
        </div>
      )}
      {state.status === "ready" && (
        <>
          {state.info.unread && (
            <div className="info-error" role="alert">
              <IconAlertTriangle size={20} stroke={1.5} aria-hidden="true" />
              <div className="detail-title">{t("info.readFailed")}</div>
            </div>
          )}
          {editableValue && (
            <CaptionSection
              key={`caption ${file.path}`}
              caption={editableValue.caption}
              onSave={caption => void editable.save({ caption })}
            />
          )}
          {photo && (
            <PeopleSection photo={photo} onFace={linked && linkedPhoto ? faceHoverOf(file.path, linked, linkedPhoto, true) : undefined} />
          )}
          {editableValue && (
            <Section title={t("photopage.tiles.rating")}>
              <RatingStars rating={editableValue.rating} onRate={editable.setRating} />
            </Section>
          )}
          <Details
            info={{ ...state.info, gps }}
            kind={file.kind}
            takenAt={editableValue?.takenAt ?? state.info.takenAt}
            onDate={editableValue ? takenAt => void editable.save({ takenAt }) : null}
            onlineMaps={settings.onlineMaps}
            place={place}
            target={target}
            category={
              linked && linkedPhoto && owner && file.kind !== "video" ? <CategoryMenu file={linked} photo={linkedPhoto} notify={notify} /> : null
            }
            onEditLocation={editableValue || owner ? () => setPicking(true) : undefined}
            serverGps={serverGps}
            edit={file.edit ?? null}
            formats={<LocalFormats files={organize.formats} current={file.path} />}
            duplicates={<LocalDuplicatesRow copies={organize.copies} />}
          />
          {linked && linkedPhoto && <StackSection file={linked} photo={linkedPhoto} onOpen={onOpen} />}
          {organize.stack && !(linkedPhoto?.stacks ?? []).some(s => s.type === "burst") && (
            <LocalStackSection current={file.path} members={organize.stack.members} onOpen={onOpen} />
          )}
          {editableValue && (
            <KeywordsSection
              key={`keywords ${file.path}`}
              keywords={editableValue.keywords}
              onSave={keywords => void editable.save({ keywords })}
            />
          )}
          <AlbumsSection photo={photo} albums={albums} api={photo ? client : null} local={libraryFile} onChanged={reloadDetails} notify={notify} />
          {libraryFile && <LocalThingsSection path={libraryFile.path} />}
          {linked && linkedPhoto && <SimilarSection file={linked} photo={linkedPhoto} onOpen={onOpen} />}
          {!linked && libraryFile && <LocalSimilarSection file={libraryFile} onOpen={onOpen} />}
        </>
      )}
      <RemoteSection file={file} details={details} setDetails={setDetails} />
      {picking && editableValue && (
        <LocalLocationPicker
          initial={gps ?? serverGps}
          initialPlace={place}
          onlineMaps={settings.onlineMaps}
          target={target}
          onSave={saveLocation}
          onRemove={removeLocation}
          onClose={() => setPicking(false)}
        />
      )}
      {picking && !editableValue && linked && (
        <LocationPicker
          file={linked}
          initial={serverGps ?? gps}
          initialPlace={linkedPhoto?.search_location ?? null}
          onlineMaps={settings.onlineMaps}
          fileKeepsPosition
          onClose={() => setPicking(false)}
          notify={notify}
        />
      )}
    </Panel>
  );
}
