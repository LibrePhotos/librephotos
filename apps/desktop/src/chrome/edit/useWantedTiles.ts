import { useEffect, useRef } from "react";
import { wantMapTiles, type MapOwner } from "../../ipc";

type TileRef = { z: number; x: number; y: number };

export function useWantedTiles(owner: MapOwner, tiles: readonly TileRef[]): void {
  const latest = useRef(tiles);
  latest.current = tiles;
  const key = tiles.map(t => `${t.z}/${t.x}/${t.y}`).join(",");
  useEffect(() => {
    wantMapTiles(owner, latest.current);
  }, [owner, key]);
  useEffect(() => () => wantMapTiles(owner, []), [owner]);
}
