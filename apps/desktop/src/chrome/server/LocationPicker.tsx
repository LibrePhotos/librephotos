import { IconMapPin, IconMapPinFilled, IconMapPinOff, IconMinus, IconPlus } from "@tabler/icons-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { mapTileUrl } from "../../ipc";
import { useWantedTiles } from "../edit/useWantedTiles";
import { formatLatLon } from "../../lib/format";
import { errorText } from "../../lib/infoCache";
import { Button } from "../../ui/Button";
import { IconButton } from "../../ui/IconButton";
import { TextInput } from "../../ui/Inputs";
import { Modal } from "../../ui/Modal";
import { placeAt, searchPlaces, setServerLocation } from "../../viewer/serverActions";
import { useAccountMatches } from "../../viewer/serverPhoto";
import type { ServerEntry } from "../../viewer/source";
import { clampZoom, panBy, parseCoordinates, pointAt, screenOf, tilesFor, type LatLon } from "../edit/mapMath";
import type { Notify } from "../Overlays";
import "./Sections.css";

const PLACE_ZOOM = 13;
const WORLD = { center: { lat: 20, lon: 0 }, zoom: 2 };
const CLICK_SLOP = 4;

export type PickedPlace = { at: LatLon; name: string };

export type LocationSource = {
  search(query: string): Promise<PickedPlace[]>;
  nameAt(at: LatLon): Promise<string | null>;
  minQuery: number;
  delayMs: number;
};

export type LocationRemoval = { message: string; run(): Promise<boolean> };

type Place = { status: "idle" } | { status: "looking" } | { status: "named"; name: string } | { status: "unnamed" };

function PickerMap({
  initial,
  position,
  focus,
  onPick,
}: {
  initial: { center: LatLon; zoom: number };
  position: LatLon | null;
  focus: { at: LatLon; turn: number } | null;
  onPick(at: LatLon): void;
}) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ w: 0, h: 0 });
  const [center, setCenter] = useState(initial.center);
  const [zoom, setZoom] = useState(initial.zoom);
  const drag = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setView({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!focus) return;
    setCenter(focus.at);
    setZoom(z => Math.max(z, PLACE_ZOOM));
  }, [focus]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom(z => clampZoom(z + (e.deltaY < 0 ? 1 : -1)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const tiles = view.w > 0 ? tilesFor(center, zoom, view) : [];
  useWantedTiles("picker", tiles);
  const pin = position && view.w > 0 ? screenOf(position, center, zoom, view) : null;
  return (
    <div
      ref={boxRef}
      className="picker-map"
      data-testid="location-picker-map"
      onPointerDown={e => {
        if (e.button !== 0 || (e.target instanceof Element && e.target.closest("button"))) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        d.moved += Math.abs(dx) + Math.abs(dy);
        d.x = e.clientX;
        d.y = e.clientY;
        setCenter(c => panBy(c, zoom, dx, dy));
      }}
      onPointerUp={e => {
        const d = drag.current;
        drag.current = null;
        if (!d || d.id !== e.pointerId || d.moved > CLICK_SLOP) return;
        const rect = e.currentTarget.getBoundingClientRect();
        onPick(pointAt(center, zoom, view, { x: e.clientX - rect.left, y: e.clientY - rect.top }));
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      {tiles.map(tile => (
        <img
          key={tile.key}
          className="map-tile"
          alt=""
          draggable={false}
          src={mapTileUrl(tile.z, tile.x, tile.y, "picker")}
          style={{ left: tile.left, top: tile.top }}
        />
      ))}
      {pin && (
        <IconMapPinFilled className="picker-pin" size={32} style={{ left: pin.x, top: pin.y }} aria-label={t("picker.picked")} />
      )}
      <div className="picker-zoom">
        <IconButton icon={IconPlus} label={t("lightbox.controls.zoomin")} size="sm" noTip onClick={() => setZoom(z => clampZoom(z + 1))} />
        <IconButton icon={IconMinus} label={t("lightbox.controls.zoomout")} size="sm" noTip onClick={() => setZoom(z => clampZoom(z - 1))} />
      </div>
      <span className="map-credit">{t("map.credit")}</span>
    </div>
  );
}

function SearchBox({ source, onPick }: { source: LocationSource; onPick(at: LatLon, name: string | null): void }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedPlace[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const coords = parseCoordinates(query);
  useEffect(() => {
    const q = query.trim();
    setError(null);
    if (q.length < source.minQuery || parseCoordinates(q)) {
      setResults(null);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      source.search(q).then(
        found => live && setResults(found),
        (err: unknown) => {
          if (!live) return;
          setResults([]);
          setError(errorText(err));
        },
      );
    }, source.delayMs);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [source, query]);
  const choose = (at: LatLon, name: string | null) => {
    onPick(at, name);
    setResults(null);
  };
  return (
    <div className="picker-search">
      <TextInput
        label={t("photopage.place")}
        placeholder={t("locationpicker.search_placeholder")}
        value={query}
        autoFocus
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (coords) choose(coords, null);
          else if (results?.[0]) choose(results[0].at, results[0].name);
        }}
      />
      {(coords || (results && results.length > 0) || error || (results && results.length === 0)) && (
        <ul className="picker-results" role="listbox" aria-label={t("lightbox.sidebar.places")}>
          {coords && (
            <li>
              <button type="button" className="album-pick" onClick={() => choose(coords, null)}>
                <IconMapPin className="album-icon" size={18} stroke={1.5} aria-hidden="true" />
                {t("locationpicker.use_coordinates", { lat: String(coords.lat), lon: String(coords.lon) })}
              </button>
            </li>
          )}
          {results?.map(r => (
            <li key={`${r.at.lat},${r.at.lon},${r.name}`}>
              <button type="button" className="album-pick" onClick={() => choose(r.at, r.name)}>
                <IconMapPin className="album-icon" size={18} stroke={1.5} aria-hidden="true" />
                <span className="album-title">{r.name}</span>
              </button>
            </li>
          ))}
          {results && results.length === 0 && !coords && <li className="section-text">{error ?? t("locationpicker.no_results")}</li>}
        </ul>
      )}
    </div>
  );
}

function ConfirmRemove({ removal, onCancel, onDone }: { removal: LocationRemoval; onCancel(): void; onDone(): void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title={t("locationpicker.remove_title")}
      onClose={onCancel}
      actions={
        <>
          <Button variant="default" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() => {
              setBusy(true);
              void removal.run().then(done => (done ? onDone() : setBusy(false)));
            }}
          >
            {t("locationpicker.remove_location")}
          </Button>
        </>
      }
    >
      <p className="section-text" data-testid="remove-location-message">
        {removal.message}
      </p>
    </Modal>
  );
}

export function PickerDialog({
  title,
  source,
  initial,
  initialPlace,
  onlineMaps,
  note,
  removal,
  onSave,
  onClose,
  saveLabel,
  ready = true,
}: {
  title: string;
  source: LocationSource;
  initial: LatLon | null;
  initialPlace: string | null;
  onlineMaps: boolean;
  note: ReactNode;
  removal: LocationRemoval | null;
  onSave(at: LatLon): Promise<boolean>;
  onClose(): void;
  saveLabel?: string;
  ready?: boolean;
}) {
  const t = useT();
  const [position, setPosition] = useState<LatLon | null>(initial);
  const [place, setPlace] = useState<Place>(initialPlace ? { status: "named", name: initialPlace } : { status: "idle" });
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const lookup = useRef(0);
  const [mapStart] = useState(() => (initial ? { center: initial, zoom: PLACE_ZOOM } : WORLD));
  const [focus, setFocus] = useState<{ at: LatLon; turn: number } | null>(null);

  const pick = (at: LatLon, name: string | null) => {
    setPosition(at);
    const turn = ++lookup.current;
    if (name) {
      setPlace({ status: "named", name });
      return;
    }
    setPlace({ status: "looking" });
    source.nameAt(at).then(
      found => turn === lookup.current && setPlace(found ? { status: "named", name: found } : { status: "unnamed" }),
      () => turn === lookup.current && setPlace({ status: "unnamed" }),
    );
  };

  const save = () => {
    if (!position || !ready) return;
    setSaving(true);
    void onSave(position).then(done => (done ? onClose() : setSaving(false)));
  };

  return (
    <Modal
      title={title}
      width={560}
      onClose={onClose}
      actions={
        <>
          {removal && initial && (
            <Button variant="neutral" leftIcon={IconMapPinOff} className="picker-remove" disabled={saving} onClick={() => setConfirming(true)}>
              {t("locationpicker.remove_location")}
            </Button>
          )}
          <Button variant="default" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button variant="filled" disabled={!position || !ready} loading={saving} onClick={save}>
            {saveLabel ?? t("save")}
          </Button>
        </>
      }
    >
      <div className="picker-body" data-testid="location-picker">
        <SearchBox
          source={source}
          onPick={(at, name) => {
            pick(at, name);
            setFocus(f => ({ at, turn: (f?.turn ?? 0) + 1 }));
          }}
        />
        <p className="section-text">{onlineMaps ? t("locationpicker.instructions") : t("picker.noMap")}</p>
        {onlineMaps && <PickerMap initial={mapStart} position={position} focus={focus} onPick={at => pick(at, null)} />}
        {position && (
          <div className="picker-picked" data-testid="picked-place">
            <IconMapPin size={18} stroke={1.5} aria-hidden="true" />
            <div>
              <div className="detail-title">
                {place.status === "named" ? place.name : place.status === "looking" ? t("locationpicker.looking_up") : t("locationpicker.place_unavailable")}
              </div>
              <div className="detail-sub info-mono">{formatLatLon(position.lat, position.lon)}</div>
            </div>
          </div>
        )}
        {note}
      </div>
      {confirming && removal && <ConfirmRemove removal={removal} onCancel={() => setConfirming(false)} onDone={onClose} />}
    </Modal>
  );
}

const SERVER_SEARCH_DELAY_MS = 400;

export function serverLocationSource(file: ServerEntry): LocationSource {
  return {
    search: async query => (await searchPlaces(file, query)).map(r => ({ at: { lat: r.lat, lon: r.lon }, name: r.display_name })),
    nameAt: at => placeAt(file, at.lat, at.lon),
    minQuery: 3,
    delayMs: SERVER_SEARCH_DELAY_MS,
  };
}

export function LocationPicker({
  file,
  initial,
  initialPlace,
  onlineMaps,
  fileKeepsPosition,
  onClose,
  notify,
}: {
  file: ServerEntry;
  initial: LatLon | null;
  initialPlace: string | null;
  onlineMaps: boolean;
  fileKeepsPosition: boolean;
  onClose(): void;
  notify: Notify;
}) {
  const t = useT();
  const matches = useAccountMatches(file);
  const source = useMemo(() => serverLocationSource(file), [file]);

  useEffect(() => {
    if (!matches) onClose();
  }, [matches, onClose]);

  const save = (at: LatLon) =>
    setServerLocation(file, at.lat, at.lon).then(
      saved => {
        notify(saved.named ? t("toasts.setlocation", { count: 1 }) : t("toasts.locationsavedwithoutplace"));
        return true;
      },
      (err: unknown) => {
        notify(t("picker.saveFailed", { error: errorText(err) }), "error");
        return false;
      },
    );

  return (
    <PickerDialog
      title={t("lightbox.sidebar.pick_location")}
      source={source}
      initial={initial}
      initialPlace={initialPlace}
      onlineMaps={onlineMaps}
      note={fileKeepsPosition && <p className="server-dim">{t("picker.fileKeeps")}</p>}
      removal={null}
      onSave={save}
      onClose={onClose}
    />
  );
}
