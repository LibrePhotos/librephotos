import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useRotatePhotosMutation } from "../../api_client/photos/hooks/useRotatePhotosMutation";
import { turnFailure, useTurnedPhoto } from "../../api_client/photos/turnedPhoto";
import { photoTurns } from "./photoTurns";

export const usePictureVersion = (imageHash: string | undefined) =>
  useSyncExternalStore(photoTurns.subscribe, () => photoTurns.get(imageHash).version);

export function usePhotoRotation(imageHash: string | undefined) {
  const photo = useSyncExternalStore(photoTurns.subscribe, () => photoTurns.get(imageHash));
  const { detailsUpdatedAt, knownRevision, knownTurnState, askRevision, refresh } = useTurnedPhoto(imageHash);
  const { turns, version, changedAt, snapping } = photo;
  const { mutateAsync: rotatePhoto } = useRotatePhotosMutation();

  useEffect(() => {
    if (!snapping || !imageHash) return;
    const raf = requestAnimationFrame(() => photoTurns.snapped(imageHash));
    return () => cancelAnimationFrame(raf);
  }, [snapping, imageHash]);

  const rotate = useCallback(
    (angle: number) => {
      if (!imageHash) return;
      const fromTurnState = photoTurns.get(imageHash).turns.length === 0 ? knownTurnState(imageHash) : undefined;
      void photoTurns.turn(imageHash, angle, {
        send: async () => {
          const answer = await rotatePhoto({ image_hash: imageHash, clockwiseDegrees: angle, fromTurnState });
          return { picturePending: answer.picture_pending === true };
        },
        failureOf: turnFailure,
        shownRevision: knownRevision(imageHash),
        askRevision: () => askRevision(imageHash),
        onNewPicture: () => refresh(imageHash),
      });
    },
    [imageHash, rotatePhoto, knownRevision, knownTurnState, askRevision, refresh]
  );

  const onImageLoad = useCallback(() => {
    if (imageHash) photoTurns.imageLoaded(imageHash);
  }, [imageHash]);

  return {
    rotationAngle: turns.reduce((sum, turn) => sum + turn.degrees, 0),
    imageCacheKey: version,
    turnedSinceDetails: turns.length > 0 || (changedAt > 0 && detailsUpdatedAt <= changedAt),
    suppressRotationTransition: snapping,
    rotate,
    onImageLoad,
  };
}
