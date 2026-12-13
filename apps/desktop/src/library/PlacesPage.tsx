import type { LocalMapBounds, LocalPlaceFilter } from "@librephotos/local-db";
import { IconMap2, IconMapOff } from "@tabler/icons-react";
import { useCallback, useMemo, useState } from "react";
import { useAppSettings } from "../edits/settings";
import { useT } from "../i18n";
import { errorText } from "../lib/infoCache";
import { Button, Loader } from "../ui/Button";
import { EmptyState } from "../ui/Display";
import { PageHeader } from "../ui/PageHeader";
import { placesInView, type LibraryFile, type PlaceCountry } from "./api";
import { LocalPlaces } from "./ExplorePage";
import { useLibraryMapPoints, useLibraryPlaces } from "./hooks";
import { PhotoMap } from "./map/PhotoMap";
import type { MapSpot } from "./map/clusters";
import { SpotCard } from "./map/SpotCard";
import "./map/Map.css";
import "./Search.css";

const townCount = (countries: readonly PlaceCountry[]) => countries.reduce((n, c) => n + c.towns.length, 0);

function TilesOff({ onShow, busy }: { onShow(): void; busy: boolean }) {
  const t = useT();
  return (
    <div className="map-off" data-testid="map-tiles-off">
      <IconMapOff size={28} stroke={1.5} aria-hidden="true" />
      <p>{t("map.tilesOff")}</p>
      <Button variant="light" leftIcon={IconMap2} loading={busy} onClick={onShow} data-testid="show-map-tiles">
        {t("map.showTiles")}
      </Button>
    </div>
  );
}

export function PlacesPage({
  onOpen,
  onArea,
  onPlace,
  notify,
}: {
  onOpen(title: string, files: LibraryFile[], index: number): void;
  onArea(area: LocalMapBounds): void;
  onPlace(place: LocalPlaceFilter): void;
  notify(text: string, kind?: "error"): void;
}) {
  const t = useT();
  const [settings, saveSettings] = useAppSettings();
  const [turningOn, setTurningOn] = useState(false);
  const points = useLibraryMapPoints();
  const [view, setView] = useState<LocalMapBounds | null>(null);
  const [spot, setSpot] = useState<MapSpot | null>(null);
  const tiles = settings.onlineMaps;
  const all = useLibraryPlaces(true);
  const inView = useMemo(
    () => (tiles && view !== null && points !== null && all !== null ? placesInView(all, points, view) : null),
    [tiles, view, points, all],
  );
  const countries = inView ?? all;
  const onView = useCallback((bounds: LocalMapBounds) => setView(bounds), []);

  const showTiles = () => {
    setTurningOn(true);
    saveSettings({ onlineMaps: true })
      .catch((err: unknown) => notify(errorText(err), "error"))
      .finally(() => setTurningOn(false));
  };

  const loading = points === null || all === null;
  const located = points?.photoCount ?? 0;
  const empty = !loading && located === 0 && (all ?? []).length === 0;
  const towns = townCount(countries ?? []);
  const subtitle = loading
    ? undefined
    : tiles
      ? `${t("placealbum.photosOnMap", { count: located })} · ${t("placealbum.placesInView", { count: towns })}`
      : t("placealbum.placecount", { count: towns });

  return (
    <>
      <PageHeader title={t("sidemenu.places")} subtitle={subtitle} loading={loading} testId="library-title" />
      {loading ? (
        <div className="page-loading">
          <Loader size={28} label={t("placealbum.maploading")} />
        </div>
      ) : empty ? (
        <EmptyState icon={IconMap2} title={t("emptystate.places.title")} description={t("emptystate.places.description")} testId="places-empty" />
      ) : (
        <div className="places-page" data-testid="places-page">
          {tiles ? (
            <div className="photo-map-wrap">
              <PhotoMap points={points?.points ?? []} spot={spot} onSpot={setSpot} onView={onView} onArea={onArea} />
              {spot && (
                <SpotCard
                  key={`${spot.lat},${spot.lon},${spot.photos}`}
                  spot={spot}
                  onClose={() => setSpot(null)}
                  onOpen={(files, index) => onOpen(t("placealbum.photosHere", { count: files.length }), files, index)}
                  onShowAll={s => onArea(s.bounds)}
                />
              )}
            </div>
          ) : (
            <TilesOff onShow={showTiles} busy={turningOn} />
          )}
          {countries && countries.length > 0 && <LocalPlaces countries={countries} onPlace={onPlace} />}
        </div>
      )}
    </>
  );
}
