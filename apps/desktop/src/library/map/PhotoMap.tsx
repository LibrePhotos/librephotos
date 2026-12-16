import type { LocalMapBounds, LocalMapPoint } from "@librephotos/local-db";
import { IconFocus2, IconMinus, IconPlus, IconSearch } from "@tabler/icons-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { mapTileUrl } from "../../ipc";
import { MAX_ZOOM, MIN_ZOOM, clampZoom, panBy, screenOf, tilesAt } from "../../chrome/edit/mapMath";
import { useWantedTiles } from "../../chrome/edit/useWantedTiles";
import { Button } from "../../ui/Button";
import { IconButton } from "../../ui/IconButton";
import {
  countLabel,
  expansionZoom,
  fitView,
  nearestCopyX,
  opensSpot,
  spotOf,
  viewBounds,
  zoomAround,
  type Cluster,
  type MapSpot,
  type MapView,
} from "./clusters";
import { useClusters } from "./useClusters";
import "./Map.css";

const CLICK_SLOP = 4;
const VIEW_SETTLE_MS = 250;
const TILE_SETTLE_MS = 200;
const MARGIN_PX = 40;
const WHEEL_STEP = 60;
const MAX_RETRIED_TILES = 1024;

let lastView: MapView | null = null;

const sizeClass = (photos: number) => (photos >= 50 ? " large" : photos >= 10 ? " medium" : "");

export function PhotoMap({
  points,
  spot,
  onSpot,
  onView,
  onArea,
}: {
  points: readonly LocalMapPoint[];
  spot: MapSpot | null;
  onSpot(spot: MapSpot | null): void;
  onView(bounds: LocalMapBounds): void;
  onArea(bounds: LocalMapBounds): void;
}) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<MapView | null>(lastView);
  const [tileZoom, setTileZoom] = useState<number | null>(lastView?.zoom ?? null);
  const drag = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);
  const onViewRef = useRef(onView);
  onViewRef.current = onView;
  const failedTiles = useRef(new Set<string>());
  const [attempts, setAttempts] = useState<ReadonlyMap<string, number>>(new Map());

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (view === null && size.w > 0) setView(fitView(points, size));
  }, [view, size, points]);

  useEffect(() => {
    if (view === null || size.w === 0) return;
    lastView = view;
    const timer = window.setTimeout(() => {
      onViewRef.current(viewBounds(view, size));
      const failed = [...failedTiles.current];
      failedTiles.current.clear();
      if (failed.length > 0)
        setAttempts(prev => new Map([...(prev.size > MAX_RETRIED_TILES ? [] : prev), ...failed.map((key): [string, number] => [key, (prev.get(key) ?? 0) + 1])]));
    }, VIEW_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [view, size]);

  const zoom = view?.zoom ?? MIN_ZOOM;
  useEffect(() => {
    if (view === null || tileZoom === view.zoom) return;
    if (tileZoom === null) {
      setTileZoom(view.zoom);
      return;
    }
    const timer = window.setTimeout(() => setTileZoom(view.zoom), TILE_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [view, tileZoom]);
  const shown = useClusters(points, zoom);
  const clusters = shown?.clusters ?? [];

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    let travelled = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      travelled += e.deltaY;
      if (Math.abs(travelled) < WHEEL_STEP) return;
      const step = travelled < 0 ? 1 : -1;
      travelled = 0;
      const rect = el.getBoundingClientRect();
      const at = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const box = { w: el.clientWidth, h: el.clientHeight };
      setView(v => {
        if (v === null) return v;
        const next = clampZoom(v.zoom + step);
        return next === v.zoom ? v : zoomAround(v, box, at, next);
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const zoomBy = (step: number) =>
    setView(v => (v === null ? v : { center: v.center, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom + step)) }));

  const pick = (cluster: Cluster) => {
    if (!view || !shown) return;
    if (opensSpot(cluster, view.zoom)) {
      onSpot(spotOf(shown.points, cluster));
      return;
    }
    onSpot(null);
    setView({ center: { lat: cluster.lat, lon: cluster.lon }, zoom: Math.min(MAX_ZOOM, expansionZoom(cluster)) });
  };

  const placed = (lat: number, lon: number) => {
    if (!view) return null;
    const p = screenOf({ lat, lon }, view.center, view.zoom, size);
    const x = nearestCopyX(p.x, size.w, view.zoom);
    if (x < -MARGIN_PX || x > size.w + MARGIN_PX || p.y < -MARGIN_PX || p.y > size.h + MARGIN_PX) return null;
    return { x, y: p.y };
  };

  const tiles = view && size.w > 0 && tileZoom !== null ? tilesAt(view.center, view.zoom, size, tileZoom) : [];
  useWantedTiles("library", tiles);
  const ring = spot ? placed(spot.lat, spot.lon) : null;
  return (
    <div
      ref={boxRef}
      className="photo-map"
      data-testid="photo-map"
      role="application"
      aria-label={t("map.libraryLabel")}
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
        setView(v => (v === null ? v : { center: panBy(v.center, v.zoom, dx, dy), zoom: v.zoom }));
      }}
      onPointerUp={e => {
        const d = drag.current;
        drag.current = null;
        if (d && d.id === e.pointerId && d.moved <= CLICK_SLOP) onSpot(null);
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
          src={mapTileUrl(tile.z, tile.x, tile.y, "library", attempts.get(tile.key) ?? 0)}
          onError={() => failedTiles.current.add(tile.key)}
          style={{ left: tile.left, top: tile.top, width: tile.size, height: tile.size }}
        />
      ))}
      {clusters.map(c => {
        const at = placed(c.lat, c.lon);
        if (!at) return null;
        const label = t("count.photos", { count: c.photos });
        return c.photos > 1 ? (
          <button
            key={c.key}
            type="button"
            className={`map-cluster${sizeClass(c.photos)}`}
            style={{ left: at.x, top: at.y }}
            aria-label={label}
            title={label}
            onClick={() => pick(c)}
          >
            {countLabel(c.photos)}
          </button>
        ) : (
          <button key={c.key} type="button" className="map-point" style={{ left: at.x, top: at.y }} aria-label={label} title={label} onClick={() => pick(c)} />
        );
      })}
      {ring && <span className="map-ring" style={{ left: ring.x, top: ring.y }} aria-hidden="true" />}
      <div className="map-top">
        <Button
          size="compact"
          variant="default"
          leftIcon={IconSearch}
          disabled={view === null}
          onClick={() => view && onArea(viewBounds(view, size))}
          data-testid="map-search-area"
        >
          {t("map.searchArea")}
        </Button>
      </div>
      <div className="photo-map-zoom">
        <IconButton icon={IconPlus} label={t("lightbox.controls.zoomin")} size="sm" noTip onClick={() => zoomBy(1)} />
        <IconButton icon={IconMinus} label={t("lightbox.controls.zoomout")} size="sm" noTip onClick={() => zoomBy(-1)} />
        <IconButton icon={IconFocus2} label={t("map.fitAll")} size="sm" noTip onClick={() => setView(fitView(points, size))} />
      </div>
      <span className="map-credit">{t("map.credit")}</span>
    </div>
  );
}
