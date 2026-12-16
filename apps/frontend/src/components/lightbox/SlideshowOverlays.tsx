import React from "react";
import { SlideshowPeopleAges } from "./SlideshowPeopleAges";
import { SlideshowQrOverlay } from "./SlideshowQrOverlay";

type QrProps = React.ComponentProps<typeof SlideshowQrOverlay>;

type Props = QrProps & Readonly<{ details: React.ComponentProps<typeof SlideshowPeopleAges>["photo"] }>;

export function SlideshowOverlays({ wall, photo, details }: Props) {
  const showing = wall.slideshow.isSlideshowActive && !wall.asleep;
  return (
    <>
      <SlideshowQrOverlay wall={wall} photo={photo} />
      <SlideshowPeopleAges showing={showing} isPublic={photo.isPublic} photo={details} />
    </>
  );
}
