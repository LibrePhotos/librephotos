import { IconPlus } from "@tabler/icons-react";
import { memo, type CSSProperties, type DragEvent, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { pictureUrlOf } from "../shared/mediaReader";
import { clipName } from "../timeline/clipName";
import { formatLength } from "../timeline/format";
import classes from "./Library.module.css";
import type { Usage } from "./usage";
import type { LibraryItem } from "./useLibrary";

export const PHOTO_DRAG_TYPE = "application/x-librephotos-photo-ids";

export type LibraryTileProps = Readonly<{
  item: LibraryItem;
  selected: boolean;
  order: number | null;
  usage: Usage | undefined;
  showAdd: boolean;
  onSelect: (item: LibraryItem, event: MouseEvent) => void;
  onAdd: (item: LibraryItem) => void;
  dragIds: (item: LibraryItem) => readonly string[];
}>;

function LibraryTileView({ item, selected, order, usage, showAdd, onSelect, onAdd, dragIds }: LibraryTileProps) {
  const { t } = useTranslation();
  const taken = clipName({ name: "", taken_at: item.takenAt });
  const usedStyle: CSSProperties | undefined =
    usage === undefined
      ? undefined
      : { left: `${usage.from * 100}%`, width: `${Math.max(4, (usage.to - usage.from) * 100)}%` };
  const label = item.video
    ? t("movieEditor.libraryVideo", { length: formatLength(item.seconds ?? 0) })
    : t("movieEditor.libraryPhoto");
  const named = taken === null ? label : `${label}, ${taken}`;
  return (
    <div className={classes.tile} data-selected={selected || undefined}>
      <button
        type="button"
        className={classes.tileButton}
        aria-pressed={selected}
        aria-label={named}
        title={taken ?? undefined}
        draggable={showAdd}
        onDragStart={(event: DragEvent) => {
          event.dataTransfer.setData(PHOTO_DRAG_TYPE, JSON.stringify(dragIds(item)));
          event.dataTransfer.effectAllowed = "copy";
        }}
        onClick={event => onSelect(item, event)}
        onDoubleClick={() => onAdd(item)}
      >
        <img
          className={classes.picture}
          src={pictureUrlOf({ image_hash: item.imageHash, thumbnail_version: item.thumbnailVersion })}
          alt=""
          loading="lazy"
          draggable={false}
        />
        {item.video && item.seconds !== null && <span className={classes.badge}>{formatLength(item.seconds)}</span>}
        {usedStyle !== undefined && <span className={classes.used} style={usedStyle} />}
        {order !== null && <span className={classes.order}>{order}</span>}
      </button>
      {showAdd && (
        <button
          type="button"
          className={classes.add}
          aria-label={t("movieEditor.addToMovie")}
          title={t("movieEditor.addToMovie")}
          onClick={() => onAdd(item)}
        >
          <IconPlus size={16} stroke={2.5} />
        </button>
      )}
    </div>
  );
}

export const LibraryTile = memo(LibraryTileView);
