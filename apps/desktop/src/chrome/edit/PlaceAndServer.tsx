import type { ApiClient, Photo, UserAlbumInfo } from "@librephotos/api-client/core";
import { IconExternalLink, IconMapPin, IconPencil, IconPlus, IconX } from "@tabler/icons-react";
import { useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { openExternal } from "../../ipc";
import { errorText } from "../../lib/infoCache";
import { formatCoordinate, formatLatLon } from "../../lib/format";
import { AddToAlbum, AlbumRow, localDestination, serverDestination, type AlbumDestination } from "../../albums/AlbumPicker";
import { addToLocalAlbum, createLocalAlbum, removeFromLocalAlbum, useLocalAlbumsOf } from "../../albums/localAlbums";
import type { LibraryFile } from "../../library/api";
import { addToServerAlbum, createServerAlbum } from "../../library/serverApi";
import { Button } from "../../ui/Button";
import { Avatar } from "../../ui/Display";
import { IconButton } from "../../ui/IconButton";
import type { FaceBox } from "../../viewer/faceHover";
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

export function AlbumsSection({
  photo,
  albums,
  api,
  local,
  onChanged,
  notify,
}: {
  photo: Photo | null;
  albums: UserAlbumInfo[] | null;
  api: ApiClient | null;
  local: LibraryFile | null;
  onChanged(): void;
  notify(text: string, tone?: "error"): void;
}) {
  const t = useT();
  const [picking, setPicking] = useState(false);
  const localAlbums = useLocalAlbumsOf(local?.id ?? null);
  const server = photo !== null && api !== null ? { photo, api } : null;
  const destinations: AlbumDestination[] = [];
  if (local) {
    destinations.push(
      localDestination(
        t("library.thisComputer"),
        async target => {
          if ("album" in target) await addToLocalAlbum(target.album.id, [local]);
          else await createLocalAlbum(target.title, [local]);
        },
        new Set((localAlbums ?? []).map(a => a.id)),
      ),
    );
  }
  if (server) {
    destinations.push(
      serverDestination(
        t("productName"),
        server.api,
        async target => {
          if ("album" in target) await addToServerAlbum(server.api, target.album, [server.photo.id]);
          else await createServerAlbum(server.api, target.title, [server.photo.id]);
        },
        new Set((albums ?? []).map(a => a.id)),
      ),
    );
  }
  const removeLocal = (album: { id: number; title: string }) => {
    if (!local) return;
    removeFromLocalAlbum(album.id, [local]).then(
      () => notify(t("albums.removedFrom", { title: album.title })),
      (err: unknown) => notify(t("albums.removeFailed", { title: album.title, error: errorText(err) }), "error"),
    );
  };
  if (destinations.length === 0 && (albums ?? []).length === 0) return null;
  const both = localAlbums !== null && localAlbums.length > 0 && albums !== null && albums.length > 0;
  return (
    <section className="section" aria-label={t("lightbox.sidebar.albums")}>
      <h3 className="section-title">{t("lightbox.sidebar.albums")}</h3>
      {localAlbums && localAlbums.length > 0 && (
        <ul className="album-list" data-testid="local-album-list" aria-label={both ? t("library.thisComputer") : undefined}>
          {localAlbums.map(a => (
            <li key={a.id} className="album-item">
              <AlbumRow title={a.title} count={null} />
              <IconButton icon={IconX} label={t("albums.removeFrom", { title: a.title })} size="sm" onClick={() => removeLocal(a)} tipEnd />
            </li>
          ))}
        </ul>
      )}
      {albums && albums.length > 0 && (
        <ul className="album-list" data-testid="album-list" aria-label={both ? t("productName") : undefined}>
          {albums.map(a => (
            <li key={a.id} className="album-item">
              <AlbumRow title={a.title} count={a.photo_count} />
            </li>
          ))}
        </ul>
      )}
      {destinations.length > 0 && (
        <div>
          <Button size="compact" variant="light" leftIcon={IconPlus} onClick={() => setPicking(true)} data-testid="info-add-to-album">
            {t("modalalbum.title")}
          </Button>
        </div>
      )}
      {picking && destinations.length > 0 && (
        <AddToAlbum
          destinations={destinations}
          onClose={() => setPicking(false)}
          onAdded={(title, where) => {
            setPicking(false);
            notify(t("albums.addedTo", { title }));
            if (where === "server") onChanged();
          }}
          onError={text => notify(text, "error")}
        />
      )}
    </section>
  );
}
