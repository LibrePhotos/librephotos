import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { QrCode } from "../sharing/QrCode";
import { qrSquares } from "../sharing/qrMatrix";
import { slideshowPhotoLink } from "./slideshowPhotoLink";
import classes from "./SlideshowQrOverlay.module.css";
import type { useWallDisplay } from "./useWallDisplay";

const QR_SIZE = 128;

type Props = Readonly<{
  wall: Pick<ReturnType<typeof useWallDisplay>, "slideshow" | "asleep" | "dialog">;
  photo: Readonly<{ isPublic: boolean; id: string; hash: string; slug?: string }>;
}>;

function PhotoQrCode({ url }: Readonly<{ url: string }>) {
  const { t } = useTranslation();
  const squares = useMemo(() => qrSquares(url), [url]);
  const pixels = squares.side * Math.max(1, Math.floor(QR_SIZE / squares.side));
  return (
    <div className={classes.overlay}>
      <QrCode squares={squares} label={t("lightbox.walldisplay.qrphoto")} size={pixels} />
    </div>
  );
}

export function SlideshowQrOverlay({ wall, photo }: Props) {
  if (!wall.slideshow.isSlideshowActive || !wall.dialog.settings.showQrCode || wall.asleep) return null;
  const url = slideshowPhotoLink({
    photoId: photo.id,
    imageHash: photo.hash,
    isPublic: photo.isPublic,
    publicAlbumSlug: photo.slug,
    currentUrl: `${window.location.pathname}${window.location.search}`,
  });
  return <PhotoQrCode url={url} />;
}
