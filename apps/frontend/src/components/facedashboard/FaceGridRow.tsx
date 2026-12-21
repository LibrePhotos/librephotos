import cx from "clsx";
import React, { useMemo } from "react";
import type { CompletePersonFace } from "../../api_client/faces/types";
import { ContentCard } from "../common/surfaces/ContentCard";
import classes from "./FaceGridRow.module.css";
import { cardFaces, cardWidths, isFoldable } from "./faceGridRows";
import type { FaceGridLayout, FaceRowKind } from "./faceGridRows";
import type { GridCell } from "./hooks/useVirtualizedGrid";
import { isLoadedFace, isPersonCell } from "./hooks/useVirtualizedGrid";

export type HeaderPlace = Readonly<{ card: boolean; expanded: boolean }>;

type Props = Readonly<{
  kind: FaceRowKind;
  cells: readonly GridCell[];
  layout: FaceGridLayout;
  style: React.CSSProperties;
  group: CompletePersonFace | undefined;
  renderHeader: (group: CompletePersonFace, place: HeaderPlace) => React.ReactNode;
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

const SECTION: HeaderPlace = { card: false, expanded: true };

function GroupTile({
  tile,
  width,
  layout,
  renderHeader,
  renderFace,
}: Readonly<{ tile: Tile; width: number; layout: FaceGridLayout } & Pick<Props, "renderHeader" | "renderFace">>) {
  const tileStyle = useMemo(() => ({ width }), [width]);
  const facesStyle = useMemo(() => ({ height: layout.cardFaceSize }), [layout.cardFaceSize]);
  const expanded = isFoldable(tile.group) && tile.faces.length === tile.group.faces.length;
  const place = useMemo(() => ({ card: true, expanded }), [expanded]);
  return (
    <ContentCard className={classes.tile} style={tileStyle} data-group-id={tile.group.id}>
      {renderHeader(tile.group, place)}
      <div className={classes.tileFaces} style={facesStyle}>
        <Faces faces={tile.faces} group={tile.group} size={layout.cardFaceSize} renderFace={renderFace} />
      </div>
    </ContentCard>
  );
}

function TilesRow({
  cells,
  layout,
  style,
  renderHeader,
  renderFace,
}: Readonly<{ cells: readonly GridCell[]; layout: FaceGridLayout; style: React.CSSProperties }> &
  Pick<Props, "renderHeader" | "renderFace">) {
  const tiles = useMemo(() => tilesOf(cells), [cells]);
  const widths = useMemo(
    () =>
      cardWidths(
        layout,
        tiles.map(tile => cardFaces(tile.group, tile.faces.length))
      ),
    [layout, tiles]
  );
  return (
    <div style={style} className={classes.tilesRow}>
      {tiles.map((tile, index) => (
        <GroupTile
          key={tile.group.id}
          tile={tile}
          width={widths[index] ?? 0}
          layout={layout}
          renderHeader={renderHeader}
          renderFace={renderFace}
        />
      ))}
    </div>
  );
}

const spacingOf = (layout: FaceGridLayout) => ({
  "--group-padding": `${layout.padding}px`,
  "--group-gap": `${layout.groupGap}px`,
});

export function FaceGridRow({ kind, cells, layout, style, group, renderHeader, renderFace }: Props) {
  const first = cells[0];
  const rowStyle = useMemo(() => ({ ...style, ...spacingOf(layout) }), [style, layout]);
  const gridStyle = useMemo(
    () => ({
      gridTemplateColumns: `repeat(${layout.columns}, ${layout.faceSize}px)`,
      gridAutoRows: `${layout.faceSize}px`,
    }),
    [layout.columns, layout.faceSize]
  );
  switch (kind) {
    case "tiles":
      return (
        <TilesRow cells={cells} layout={layout} style={rowStyle} renderHeader={renderHeader} renderFace={renderFace} />
      );
    case "header":
      return (
        <div style={rowStyle} className={classes.row}>
          <div className={cx(classes.band, classes.bandTop)} data-group-id={group?.id} data-group-header={group?.id}>
            {first && isPersonCell(first) ? renderHeader(first, SECTION) : null}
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
