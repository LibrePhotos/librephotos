import { IconLayoutGrid, IconX } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import { imageUrl } from "../../ipc";
import { Button } from "../../ui/Button";
import { IconButton } from "../../ui/IconButton";
import { librarySearch, type LibraryFile } from "../api";
import type { MapSpot } from "./PhotoMap";

const PREVIEWS = 4;

type Loaded = { spot: MapSpot; files: LibraryFile[] } | { spot: MapSpot; error: true };

export function SpotCard({
  spot,
  onClose,
  onOpen,
  onShowAll,
}: {
  spot: MapSpot;
  onClose(): void;
  onOpen(files: LibraryFile[], index: number): void;
  onShowAll(spot: MapSpot): void;
}) {
  const t = useT();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    let live = true;
    librarySearch("", { filter: { area: spot.bounds }, order: "newest" }).then(
      files => live && setLoaded({ spot, files }),
      () => live && setLoaded({ spot, error: true }),
    );
    return () => {
      live = false;
    };
  }, [spot]);
  const current = loaded !== null && loaded.spot === spot ? loaded : null;
  const files = current && "files" in current ? current.files : null;
  const title = files ? t("placealbum.photosHere", { count: files.length }) : current ? t("map.spotFailed") : t("loading");
  return (
    <div className="map-spot" role="dialog" aria-label={title} data-testid="map-spot">
      <div className="map-spot-head">
        <span aria-live="polite">{title}</span>
        <IconButton icon={IconX} label={t("close")} size="sm" noTip onClick={onClose} />
      </div>
      {files && files.length > 0 && (
        <>
          <div className="map-spot-thumbs">
            {files.slice(0, PREVIEWS).map((f, i) => (
              <button key={f.path} type="button" className="map-spot-thumb" aria-label={t("placealbum.openPhoto")} onClick={() => onOpen(files, i)}>
                <img src={imageUrl(f, "thumb", 0, 0, "low")} alt="" draggable={false} />
              </button>
            ))}
          </div>
          <div className="map-spot-actions">
            <Button size="compact" variant="filled" onClick={() => onOpen(files, 0)}>
              {t("placealbum.openPhotos", { count: files.length })}
            </Button>
            <Button size="compact" variant="subtle" leftIcon={IconLayoutGrid} onClick={() => onShowAll(spot)}>
              {t("map.showInGrid")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
