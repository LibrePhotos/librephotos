import { IconAlertTriangleFilled, IconCheck } from "@tabler/icons-react";
import { memo, type DragEvent } from "react";
import { useTranslation } from "react-i18next";
import { pictureUrlOf } from "../../videoeditor/shared/mediaReader";
import { captionDate } from "../text/caption";
import { writePhotoDrag } from "../workspace/photoDrag";
import classes from "./Panels.module.css";
import type { SourcePhoto } from "./photoSource";

export type PhotoTileProps = Readonly<{
  photo: SourcePhoto;
  used: boolean;
  lowResolution: boolean;
  onPick: (photo: SourcePhoto) => void;
}>;

export const PhotoTile = memo(function PhotoTile({ photo, used, lowResolution, onPick }: PhotoTileProps) {
  const { t } = useTranslation();
  const date = captionDate(photo.takenAt);
  const name = date === "" ? t("photoBookEditor.panels.photo") : t("photoBookEditor.panels.photoOn", { date });
  const label = used ? t("photoBookEditor.panels.usedPhoto", { name }) : name;
  return (
    <button
      type="button"
      className={classes.tile}
      aria-label={label}
      title={date === "" ? undefined : date}
      draggable
      onDragStart={(event: DragEvent) => writePhotoDrag(event, photo.id)}
      onClick={() => onPick(photo)}
    >
      <img
        className={classes.picture}
        src={pictureUrlOf({ image_hash: photo.imageHash, thumbnail_version: photo.thumbnailVersion })}
        alt=""
        loading="lazy"
        draggable={false}
      />
      {used && (
        <span className={classes.used} aria-hidden>
          <IconCheck size={12} stroke={3} />
        </span>
      )}
      {lowResolution && (
        <span className={classes.low} aria-hidden>
          <IconAlertTriangleFilled size={14} />
        </span>
      )}
    </button>
  );
});
