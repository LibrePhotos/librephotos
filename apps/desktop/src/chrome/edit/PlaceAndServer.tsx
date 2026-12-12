import type { ApiClient, Photo, UserAlbumInfo } from "@librephotos/api-client/core";
import { IconExternalLink, IconLibraryPhoto, IconMapPin, IconPencil, IconPlus } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { openExternal } from "../../ipc";
import { errorText } from "../../lib/infoCache";
import { formatCoordinate, formatLatLon } from "../../lib/format";
import { addToServerAlbum, createServerAlbum, fetchAlbumList, type AlbumTarget } from "../../library/serverApi";
import { Button } from "../../ui/Button";
import { Avatar } from "../../ui/Display";
import { IconButton } from "../../ui/IconButton";
import type { FaceBox } from "../../viewer/faceHover";
import { TextInput } from "../../ui/Inputs";
import { Modal } from "../../ui/Modal";
import { DetailRow, Section } from "../../ui/Panel";
import "./Edit.css";

const TILE = 256;
const ZOOM = 14;

export function mapLink(lat: number, lon: number): string {
  const la = lat.toFixed(6);
  const lo = lon.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${la}&mlon=${lo}#map=16/${la}/${lo}`;
}

export function tileOf(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom;
  const rad = (lat * Math.PI) / 180;
  const x = ((lon + 180) / 360) * n;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return { x, y };
}

function TileMap({ lat, lon }: { lat: number; lon: number }) {
  const t = useT();
  const { x, y } = tileOf(lat, lon, ZOOM);
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const n = 2 ** ZOOM;
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = (((cx + dx) % n) + n) % n;
      const ty = cy + dy;
      if (ty < 0 || ty >= n) continue;
      tiles.push(
        <img
          key={`${dx},${dy}`}
          className="map-tile"
          alt=""
          draggable={false}
          src={`https://tile.openstreetmap.org/${ZOOM}/${tx}/${ty}.png`}
          style={{
            left: `calc(50% + ${(cx + dx - x) * TILE}px)`,
            top: `calc(50% + ${(cy + dy - y) * TILE}px)`,
          }}
        />,
      );
    }
  }
  return (
    <div className="map-box" role="img" aria-label={t("map.label")}>
      {tiles}
      <IconMapPin className="map-pin" size={30} stroke={2} aria-hidden="true" />
      <span className="map-credit">{t("map.credit")}</span>
    </div>
  );
}

function EditLocation({ onEdit }: { onEdit(): void }) {
  const t = useT();
  return <IconButton icon={IconPencil} label={t("lightbox.sidebar.update_location")} size="sm" onClick={onEdit} tipEnd />;
}

export function LocationSection({
  lat,
  lon,
  place,
  onlineMaps,
  copyButton,
  onEdit,
}: {
  lat: number | null;
  lon: number | null;
  place: string | null;
  onlineMaps: boolean;
  copyButton: ReactNode;
  onEdit?: () => void;
}) {
  const t = useT();
  if (lat === null || lon === null) {
    return (
      <DetailRow
        icon={IconMapPin}
        label={t("lightbox.sidebar.location")}
        title={
          <span className="inline-edit">
            <span className="lp-remote-dim">{t("lightbox.sidebar.no_location")}</span>
            {onEdit && <EditLocation onEdit={onEdit} />}
          </span>
        }
      />
    );
  }
  const open = () => void openExternal(mapLink(lat, lon)).catch(() => undefined);
  const name = place ?? `${formatCoordinate(lat, t("map.north"), t("map.south"))}, ${formatCoordinate(lon, t("map.east"), t("map.west"))}`;
  return (
    <DetailRow
      icon={IconMapPin}
      label={t("lightbox.sidebar.location")}
      title={
        onEdit ? (
          <span className="inline-edit">
            {name}
            <EditLocation onEdit={onEdit} />
          </span>
        ) : (
          name
        )
      }
      sub={[
        <>
          <span className="info-mono">{formatLatLon(lat, lon)}</span>
          {copyButton}
        </>,
        <button type="button" className="map-link" onClick={open}>
          <IconExternalLink size={13} stroke={1.75} aria-hidden="true" />
          {t("map.open")}
        </button>,
      ]}
    >
      {onlineMaps && <TileMap lat={lat} lon={lon} />}
    </DetailRow>
  );
}

export function PeopleSection({ photo, onFace }: { photo: Photo; onFace?: (box: FaceBox | null) => void }) {
  const t = useT();
  const people = photo.people;
  if (people.length === 0) return null;
  return (
    <Section title={t("lightbox.sidebar.people")}>
      <ul className="people-list" data-testid="people-list">
        {people.map(p => (
          <li
            key={p.face_id}
            className="people-item"
            onPointerEnter={onFace ? () => onFace(p.location) : undefined}
            onPointerLeave={onFace ? () => onFace(null) : undefined}
          >
            <Avatar name={p.name || "?"} size={32} />
            <span>{p.name || t("info.unknownPerson")}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function AlbumRow({ album }: { album: UserAlbumInfo }) {
  const t = useT();
  return (
    <>
      <IconLibraryPhoto className="album-icon" size={20} stroke={1.5} aria-hidden="true" />
      <span className="album-text">
        <span className="album-title">{album.title}</span>
        <span className="album-count">
          {t("modalalbum.items", { count: album.photo_count })}
        </span>
      </span>
    </>
  );
}

export function AlbumsSection({
  photo,
  albums,
  api,
  onChanged,
  notify,
}: {
  photo: Photo;
  albums: UserAlbumInfo[] | null;
  api: ApiClient | null;
  onChanged(): void;
  notify(text: string, tone?: "error"): void;
}) {
  const t = useT();
  const [picking, setPicking] = useState(false);
  return (
    <section className="section" aria-label={t("lightbox.sidebar.albums")}>
      <h3 className="section-title">{t("lightbox.sidebar.albums")}</h3>
      {albums && albums.length > 0 && (
        <ul className="album-list" data-testid="album-list">
          {albums.map(a => (
            <li key={a.id} className="album-item">
              <AlbumRow album={a} />
            </li>
          ))}
        </ul>
      )}
      {api && (
        <div>
          <Button size="compact" variant="light" leftIcon={IconPlus} onClick={() => setPicking(true)}>
            {t("modalalbum.title")}
          </Button>
        </div>
      )}
      {api && picking && (
        <AddToAlbum
          api={api}
          add={async target => {
            if ("album" in target) await addToServerAlbum(api, target.album, [photo.id]);
            else await createServerAlbum(api, target.title, [photo.id]);
          }}
          inAlbums={new Set((albums ?? []).map(a => a.id))}
          onClose={() => setPicking(false)}
          onAdded={title => {
            setPicking(false);
            notify(t("albums.addedTo", { title }));
            onChanged();
          }}
          onError={text => notify(text, "error")}
        />
      )}
    </section>
  );
}

export function AddToAlbum({
  api,
  add,
  inAlbums,
  onClose,
  onAdded,
  onError,
  note,
}: {
  api: ApiClient;
  add(target: AlbumTarget): Promise<void>;
  inAlbums: Set<number>;
  onClose(): void;
  onAdded(title: string): void;
  onError(text: string): void;
  note?: ReactNode;
}) {
  const t = useT();
  const [albums, setAlbums] = useState<UserAlbumInfo[] | null>(null);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const errorRef = useRef(onError);
  errorRef.current = onError;
  useEffect(() => {
    let live = true;
    fetchAlbumList(api).then(
      list => live && setAlbums(list),
      (err: unknown) => {
        if (!live) return;
        setAlbums([]);
        errorRef.current(t("albums.loadFailed", { error: errorText(err) }));
      },
    );
    return () => {
      live = false;
    };
  }, [api]);
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (albums ?? []).filter(a => !inAlbums.has(a.id) && (q === "" || a.title.toLowerCase().includes(q)));
  }, [albums, filter, inAlbums]);
  const exact = (albums ?? []).some(a => a.title.trim().toLowerCase() === filter.trim().toLowerCase());
  const run = (title: string, target: AlbumTarget) => {
    setBusy(true);
    add(target).then(
      () => onAdded(title),
      (err: unknown) => {
        setBusy(false);
        onError(t("albums.addFailed", { title, error: errorText(err) }));
      },
    );
  };
  return (
    <Modal
      title={t("modalalbum.title")}
      onClose={onClose}
      actions={
        <Button variant="default" onClick={onClose}>
          {t("cancel")}
        </Button>
      }
    >
      {note && <p className="section-text">{note}</p>}
      <TextInput
        label={t("selectionactions.album")}
        placeholder={t("albums.searchOrName")}
        value={filter}
        autoFocus
        onChange={e => setFilter(e.target.value)}
      />
      <ul className="album-picker" aria-busy={albums === null || busy}>
        {filter.trim() !== "" && !exact && (
          <li>
            <button
              type="button"
              className="album-pick"
              disabled={busy}
              onClick={() => run(filter.trim(), { title: filter.trim() })}
            >
              <IconPlus className="album-icon" size={20} stroke={1.5} aria-hidden="true" />
              <span className="album-text">
                <span className="album-title">{t("albums.newNamed", { title: filter.trim() })}</span>
              </span>
            </button>
          </li>
        )}
        {shown.map(a => (
          <li key={a.id}>
            <button
              type="button"
              className="album-pick"
              disabled={busy}
              onClick={() => run(a.title, { album: a })}
            >
              <AlbumRow album={a} />
            </button>
          </li>
        ))}
        {albums !== null && shown.length === 0 && filter.trim() === "" && <li className="section-text">{t("albums.noOthers")}</li>}
      </ul>
    </Modal>
  );
}
