import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { QrCode } from "../sharing/QrCode";
import { qrSquares } from "../sharing/qrMatrix";
import { slideshowPhotoLink } from "./slideshowPhotoLink";
import classes from "./SlideshowQrOverlay.module.css";
import type { useWallDisplay } from "./useWallDisplay";

const QR_SIZE = 128;

type Props = Readonly<{
  wall: ReturnType<typeof useWallDisplay>;
  id: string;
  hash: string;
  slug?: string;
}>;

export function SlideshowQrOverlay({ wall, id, hash, slug }: Props) {
  const { t } = useTranslation();
  const url = slideshowPhotoLink({
    photoId: id,
    imageHash: hash,
    isPublic: wall.isPublic,
    publicAlbumSlug: slug,
    currentUrl: `${window.location.pathname}${window.location.search}`,
  });
  const squares = useMemo(() => qrSquares(url), [url]);
  if (!wall.slideshow.isSlideshowActive || !wall.settings.showQrCode || wall.asleep) return null;
  const pixels = squares.side * Math.max(1, Math.floor(QR_SIZE / squares.side));
  return (
    <div className={classes.overlay}>
      <QrCode squares={squares} label={t("lightbox.walldisplay.qrphoto")} size={pixels} />
    </div>
  );
}
