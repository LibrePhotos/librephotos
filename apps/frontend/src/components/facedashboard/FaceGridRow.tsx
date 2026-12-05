import cx from "clsx";
import React, { useMemo } from "react";
import type { CompletePersonFace } from "../../api_client/faces/types";
import { ContentCard } from "../common/surfaces/ContentCard";
import classes from "./FaceGridRow.module.css";
import { tileCells, tileWidth } from "./faceGridRows";
import type { FaceGridLayout, FaceRowKind } from "./faceGridRows";
import type { GridCell } from "./hooks/useVirtualizedGrid";
import { isLoadedFace, isPersonCell } from "./hooks/useVirtualizedGrid";

export type HeaderVariant = "tile" | "section";

type Props = Readonly<{
  kind: FaceRowKind;
  cells: readonly GridCell[];
  layout: FaceGridLayout;
  style: React.CSSProperties;
  group: CompletePersonFace | undefined;
  renderHeader: (group: CompletePersonFace, variant: HeaderVariant) => React.ReactNode;
  renderFace: (face: GridCell, group: CompletePersonFace | undefined) => React.ReactNode;
}>;

type Tile = { group: CompletePersonFace; faces: GridCell[] };

function tilesOf(cells: readonly GridCell[]): Tile[] {
  const tiles: Tile[] = [];
  for (const cell of cells) {
    if (isPersonCell(cell)) tiles.push({ group: cell, faces: [] });
    else tiles.at(-1)?.faces.push(cell);
  }
  return tiles;
}

const sizeOf = (size: number): React.CSSProperties => ({ width: size, height: size });

function Faces({
  faces,
  group,
  size,
  renderFace,
}: Readonly<{
  faces: readonly GridCell[];
  group: CompletePersonFace | undefined;
  size: number;
  renderFace: Props["renderFace"];
}>) {
  const cellStyle = useMemo(() => sizeOf(size), [size]);
  return faces.map(face => (
    <div key={isLoadedFace(face) ? face.id : `placeholder-${face.id}`} className={classes.faceCell} style={cellStyle}>
      {renderFace(face, group)}
    </div>
  ));
}

function GroupTile({
  tile,
  layout,
  renderHeader,
  renderFace,
}: Readonly<{ tile: Tile; layout: FaceGridLayout } & Pick<Props, "renderHeader" | "renderFace">>) {
  const count = tile.faces.length;
  const tileStyle = useMemo(() => ({ width: tileWidth(layout, count) }), [layout, count]);
  const facesStyle = useMemo(() => ({ height: layout.tileFaceSize }), [layout.tileFaceSize]);
  return (
    <ContentCard className={classes.tile} style={tileStyle} data-group-id={tile.group.id}>
      {renderHeader(tile.group, "tile")}
      <div
        className={classes.tileFaces}
        style={facesStyle}
        data-centred={count < tileCells(layout, count) || undefined}
      >
        <Faces faces={tile.faces} group={tile.group} size={layout.tileFaceSize} renderFace={renderFace} />
      </div>
    </ContentCard>
  );
}

const spacingOf = (layout: FaceGridLayout) => ({
  "--group-padding": `${layout.padding}px`,
  "--group-header-padding": `${layout.headerPadding}px`,
  "--group-gap": `${layout.groupGap}px`,
});

export function FaceGridRow({ kind, cells, layout, style, group, renderHeader, renderFace }: Props) {
  const first = cells[0];
  const rowStyle = useMemo(() => ({ ...style, ...spacingOf(layout) }), [style, layout]);
  const gridStyle = useMemo(
    () => ({
      gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
      gridAutoRows: `${layout.faceSize}px`,
    }),
    [layout.columns, layout.faceSize]
  );
  switch (kind) {
    case "tiles":
      return (
        <div style={rowStyle} className={classes.tilesRow}>
          {tilesOf(cells).map(tile => (
            <GroupTile
              key={tile.group.id}
              tile={tile}
              layout={layout}
              renderHeader={renderHeader}
              renderFace={renderFace}
            />
          ))}
        </div>
      );
    case "header":
      return (
        <div style={rowStyle} className={classes.row}>
          <div className={cx(classes.band, classes.bandTop)} data-group-id={group?.id}>
            {first && isPersonCell(first) ? renderHeader(first, "section") : null}
          </div>
        </div>
      );
    case "faces":
    case "lastFaces":
      return (
        <div style={rowStyle} className={cx(classes.row, kind === "lastFaces" && classes.lastRow)}>
          <div className={cx(classes.band, kind === "lastFaces" && classes.bandBottom)} data-group-id={group?.id}>
            <div className={classes.sectionFaces} style={gridStyle}>
              <Faces faces={cells} group={group} size={layout.faceSize} renderFace={renderFace} />
            </div>
          </div>
        </div>
      );
  }
}
