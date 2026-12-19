import type { ColorLabel, Photo, Pick, User } from "@librephotos/api-client";
import { useCallback, useState } from "react";
import {
  useFetchPhotoSharesQuery,
  useMarkPhotosDeletedMutation,
  useSetFavoritePhotosMutation,
  useSetPhotosArchivedMutation,
  useSetPhotosColorLabelMutation,
  useSetPhotosHiddenMutation,
  useSetPhotosPickMutation,
  useSetPhotosRatingMutation,
} from "../../api_client/photos/hooks";
import type { PhotoSelection } from "../../api_client/photos/photoSelection";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { useSettleEach } from "../../api_client/useSettleEach";
import { showsPhotoLabels } from "../../util/photoLabels";
import { isFavorite as isFavoriteFor, ratesWithStars } from "../../util/rating";
import { useShowsSharing } from "../sharing/useShowsSharing";

type Options = {
  /** null or undefined while the details load, or when there are none to load. */
  photoDetail: Photo | null | undefined;
  /** A viewer who is not the owner: every action is a no-op, and nothing owner-only is fetched. */
  isPublic: boolean;
  /** Called once the photo was moved to (or restored from) the trash. */
  onAfterTrashToggle?: () => void;
  /** Runs the trash request, at once or after a question (the lightbox's unsaved edits). */
  beforeTrash?: (trash: () => void) => void;
};

/**
 * The owner's actions on one photo, shared by the lightbox toolbar and the
 * photo page: favourite (or the star rating, #2202), hide, archive (#545), share link and trash, with their state. Each
 * action does nothing without details or for a viewer who is not the owner,
 * so a keyboard shortcut can call it blindly. The labels are each surface's
 * own: the lightbox names its shortcut keys, the page has none.
 */
export function usePhotoActions({ photoDetail, isPublic, onAfterTrashToggle, beforeTrash }: Options) {
  const { data: userDetails } = useCurrentUserSelfDetailsQuery();
  const { mutate: setFavorite } = useSetFavoritePhotosMutation();
  const { mutate: setHidden } = useSetPhotosHiddenMutation();
  const { mutate: setArchived } = useSetPhotosArchivedMutation();
  const settleEach = useSettleEach();
  const showsSharing = useShowsSharing();
  const { mutateAsync: markDeleted } = useMarkPhotosDeletedMutation();
  // Whether this photo has a live share link, for the share button's colour.
  const { data: photoShares } = useFetchPhotoSharesQuery(!isPublic);
  // The share link dialog is open while this holds the photo's id.
  const [sharingPhotoId, setSharingPhotoId] = useState<string | null>(null);

  const photo = isPublic ? null : (photoDetail ?? null);
  // No guessed threshold: nothing is a favorite until the user has loaded.
  const isFavorite = !!photoDetail && isFavoriteFor(photoDetail.rating, userDetails);
  const rating = useStarRating(photo, photoDetail, userDetails);
  const isHidden = !!photoDetail?.hidden;
  const isArchived = !!photoDetail?.archived;
  // In the trash the same action restores the photo instead: trashing it
  // again was a no-op that reported "0 photos moved to trash".
  const inTrash = !!photoDetail?.in_trashcan;
  const isShared = !!photoDetail && !!photoShares?.some(share => share.photo_id === photoDetail.id);
  // Rescan and face detection touch the files, so only the owner gets them (#2214, #524).
  const isOwner = ownsPhoto(photo, userDetails);
  const labels = usePhotoLabels(isOwner && showsPhotoLabels(userDetails) ? photo : null);

  const favoriteMode = userDetails !== undefined && !rating.ratesWithStars;
  const toggleFavorite = useCallback(() => {
    if (photo && favoriteMode) setFavorite({ image_hashes: [photo.image_hash], favorite: !isFavorite });
  }, [photo, favoriteMode, isFavorite, setFavorite]);

  const toggleHidden = useCallback(() => {
    if (photo) setHidden({ image_hashes: [photo.image_hash], hidden: !photo.hidden });
  }, [photo, setHidden]);

  const toggleArchived = useCallback(() => {
    if (photo) setArchived({ image_hashes: [photo.image_hash], archived: !photo.archived });
  }, [photo, setArchived]);

  // A share link carries its own random slug, so it can be rotated or revoked
  // later; the old thumbnails_big URL came from the file content and could
  // never be withdrawn (issue #2028). It is independent of the photo's
  // "public" flag, which the bulk Make Public action still controls.
  const openShareLink = useCallback(() => {
    if (photo && showsSharing) setSharingPhotoId(photo.id);
  }, [photo, showsSharing]);
  const closeShareLink = useCallback(() => setSharingPhotoId(null), []);

  const toggleTrash = useCallback(() => {
    if (!photo) return;
    const trash = () =>
      settleEach(
        markDeleted,
        { image_hashes: [photo.image_hash], deleted: !photo.in_trashcan },
        { onSuccess: () => onAfterTrashToggle?.() }
      );
    if (beforeTrash) beforeTrash(trash);
    else trash();
  }, [photo, markDeleted, onAfterTrashToggle, beforeTrash, settleEach]);

  return {
    isFavorite,
    toggleFavorite,
    ...rating,
    ...labels,
    isHidden,
    toggleHidden,
    isArchived,
    toggleArchived,
    showsSharing,
    isShared,
    sharingPhotoId,
    openShareLink,
    closeShareLink,
    inTrash,
    toggleTrash,
    isOwner,
  };
}

export type PhotoActions = ReturnType<typeof usePhotoActions>;

function ownsPhoto(photo: Photo | null, user: User | undefined): photo is Photo {
  return photo !== null && user !== undefined && photo.owner.id === user.id;
}

function pendingFor<T>(
  imageHash: string | undefined,
  isPending: boolean,
  variables: PhotoSelection | undefined,
  value: T | undefined
) {
  if (!isPending || variables === undefined || variables.select_all) return undefined;
  return variables.image_hashes[0] === imageHash ? value : undefined;
}

function usePhotoLabels(photo: Photo | null) {
  const colorMutation = useSetPhotosColorLabelMutation();
  const pickMutation = useSetPhotosPickMutation();
  const imageHash = photo?.image_hash;
  const colorLabel: ColorLabel =
    pendingFor(imageHash, colorMutation.isPending, colorMutation.variables, colorMutation.variables?.color_label) ??
    photo?.color_label ??
    "none";
  const pick: Pick =
    pendingFor(imageHash, pickMutation.isPending, pickMutation.variables, pickMutation.variables?.pick) ??
    photo?.pick ??
    "none";
  const { mutate: mutateColor } = colorMutation;
  const { mutate: mutatePick } = pickMutation;
  const toggleColorLabel = useCallback(
    (label: ColorLabel) => {
      if (imageHash === undefined) return;
      mutateColor({ image_hashes: [imageHash], color_label: label === colorLabel ? "none" : label });
    },
    [imageHash, colorLabel, mutateColor]
  );
  const setPick = useCallback(
    (value: Pick) => {
      if (imageHash !== undefined && value !== pick) mutatePick({ image_hashes: [imageHash], pick: value });
    },
    [imageHash, pick, mutatePick]
  );
  return { canLabel: photo !== null, colorLabel, pick, toggleColorLabel, setPick };
}

/**
 * The 0-5 star rating in stars mode (#2202): whether the user rates with
 * stars, the rating to show (the one being saved, until the details have it;
 * a failed save falls back to the stored one), and the setter, which acts only
 * on the owner's own photo in stars mode.
 */
function useStarRating(photo: Photo | null, photoDetail: Photo | null | undefined, user: User | undefined) {
  const { mutate, isPending, variables } = useSetPhotosRatingMutation();
  const stars = ratesWithStars(user);
  const canRate = stars && ownsPhoto(photo, user);
  const imageHash = photoDetail?.image_hash;
  const pending = isPending && variables?.image_hashes[0] === imageHash ? variables?.rating : undefined;
  const setRating = useCallback(
    (value: number) => {
      if (canRate && imageHash !== undefined) mutate({ image_hashes: [imageHash], rating: value });
    },
    [canRate, imageHash, mutate]
  );
  return { ratesWithStars: stars, canRate, rating: pending ?? photoDetail?.rating ?? 0, setRating };
}
