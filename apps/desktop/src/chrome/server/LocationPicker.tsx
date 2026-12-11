import type { GeocodeResult } from "@librephotos/api-client/core";
import { IconMapPin, IconMapPinFilled, IconMinus, IconPlus } from "@tabler/icons-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
      {tiles.map(t => (
        <img
          key={t.key}
          className="map-tile"
          alt=""
          draggable={false}
          src={`https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`}
          style={{ left: t.left, top: t.top }}
        />
      ))}
      {pin && (
        <IconMapPinFilled className="picker-pin" size={32} style={{ left: pin.x, top: pin.y }} aria-label="Picked location" />
      )}
      <div className="picker-zoom">
        <IconButton icon={IconPlus} label="Zoom in" size="sm" noTip onClick={() => setZoom(z => clampZoom(z + 1))} />
        <IconButton icon={IconMinus} label="Zoom out" size="sm" noTip onClick={() => setZoom(z => clampZoom(z - 1))} />
      </div>
      <span className="map-credit">© OpenStreetMap contributors</span>
    </div>
  );
}

function SearchBox({ file, onPick }: { file: ServerEntry; onPick(at: LatLon, name: string | null): void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodeResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const coords = parseCoordinates(query);
  useEffect(() => {
    const q = query.trim();
    setError(null);
    if (q.length < 3 || parseCoordinates(q)) {
      setResults(null);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      searchPlaces(file, q).then(
        found => live && setResults(found),
        (err: unknown) => {
          if (!live) return;
          setResults([]);
          setError(errorText(err));
        },
      );
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [file, query]);
  const choose = (at: LatLon, name: string | null) => {
    onPick(at, name);
    setResults(null);
  };
  return (
    <div className="picker-search">
      <TextInput
        label="Place"
        placeholder="Search for a place or paste coordinates..."
        value={query}
        autoFocus
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (coords) choose(coords, null);
          else if (results?.[0]) choose({ lat: results[0].lat, lon: results[0].lon }, results[0].display_name);
        }}
      />
      {(coords || (results && results.length > 0) || error || (results && results.length === 0)) && (
        <ul className="picker-results" role="listbox" aria-label="Places">
          {coords && (
            <li>
              <button type="button" className="album-pick" onClick={() => choose(coords, null)}>
                <IconMapPin className="album-icon" size={18} stroke={1.5} aria-hidden="true" />
                Use coordinates {coords.lat}, {coords.lon}
              </button>
            </li>
          )}
          {results?.map(r => (
            <li key={`${r.lat},${r.lon},${r.display_name}`}>
              <button type="button" className="album-pick" onClick={() => choose({ lat: r.lat, lon: r.lon }, r.display_name)}>
                <IconMapPin className="album-icon" size={18} stroke={1.5} aria-hidden="true" />
                <span className="album-title">{r.display_name}</span>
              </button>
            </li>
          ))}
          {results && results.length === 0 && !coords && <li className="section-text">{error ?? "No locations found"}</li>}
        </ul>
      )}
    </div>
  );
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
  const [position, setPosition] = useState<LatLon | null>(initial);
  const [place, setPlace] = useState<Place>(initialPlace ? { status: "named", name: initialPlace } : { status: "idle" });
  const [saving, setSaving] = useState(false);
  const matches = useAccountMatches(file);
  const lookup = useRef(0);
  const [mapStart] = useState(() => (initial ? { center: initial, zoom: PLACE_ZOOM } : WORLD));
  const [focus, setFocus] = useState<{ at: LatLon; turn: number } | null>(null);

  useEffect(() => {
    if (!matches) onClose();
  }, [matches, onClose]);

  const pick = (at: LatLon, name: string | null) => {
    setPosition(at);
    const turn = ++lookup.current;
    if (name) {
      setPlace({ status: "named", name });
      return;
    }
    setPlace({ status: "looking" });
    placeAt(file, at.lat, at.lon).then(
      found => turn === lookup.current && setPlace(found ? { status: "named", name: found } : { status: "unnamed" }),
      () => turn === lookup.current && setPlace({ status: "unnamed" }),
    );
  };

  const save = () => {
    if (!position) return;
    setSaving(true);
    setServerLocation(file, position.lat, position.lon).then(
      saved => {
        notify(saved.named ? "Location set for 1 photo." : "Location saved. The place name could not be looked up.");
        onClose();
      },
      (err: unknown) => {
        setSaving(false);
        notify(`The location could not be set: ${errorText(err)}`, "error");
      },
    );
  };

  return (
    <Modal
      title="Pick location"
      width={560}
      onClose={onClose}
      actions={
        <>
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="filled" disabled={!position} loading={saving} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="picker-body" onKeyDown={e => e.stopPropagation()} data-testid="location-picker">
        <SearchBox
          file={file}
          onPick={(at, name) => {
            pick(at, name);
            setFocus(f => ({ at, turn: (f?.turn ?? 0) + 1 }));
          }}
        />
        <p className="section-text">
          {onlineMaps
            ? "Click the map to set the location, search for a place, or paste coordinates."
            : "Search above or paste coordinates. The map is turned off in Settings."}
        </p>
        {onlineMaps && <PickerMap initial={mapStart} position={position} focus={focus} onPick={at => pick(at, null)} />}
        {position && (
          <div className="picker-picked" data-testid="picked-place">
            <IconMapPin size={18} stroke={1.5} aria-hidden="true" />
            <div>
              <div className="detail-title">
                {place.status === "named" ? place.name : place.status === "looking" ? "Looking up the place…" : "Place name unavailable"}
              </div>
              <div className="detail-sub info-mono">{formatLatLon(position.lat, position.lon)}</div>
            </div>
          </div>
        )}
        {fileKeepsPosition && (
          <p className="server-dim">The location is saved on LibrePhotos only. The file on this computer keeps its own position.</p>
        )}
      </div>
    </Modal>
  );
}
