import React from "react";
import classes from "./FaceOverlay.module.css";
import type { FaceOverlayProps } from "./lightbox.types";

type Box = NonNullable<FaceOverlayProps["faceLocation"]>;
type Size = FaceOverlayProps["imageDimensions"];

function boxPlacement(box: Box, frame: Size): React.CSSProperties | null {
  if (!frame.width || !frame.height) return null;
  return {
    top: `${(box.top / frame.height) * 100}%`,
    left: `${(box.left / frame.width) * 100}%`,
    width: `${((box.right - box.left) / frame.width) * 100}%`,
    height: `${((box.bottom - box.top) / frame.height) * 100}%`,
  };
}

export function FaceOverlay({ faceLocation, imageDimensions, spotlight = false }: FaceOverlayProps) {
  const placement = faceLocation ? boxPlacement(faceLocation, imageDimensions) : null;
  if (!placement) return null;
  return <div className={classes.face} data-spotlight={spotlight || undefined} style={placement} aria-hidden="true" />;
}
