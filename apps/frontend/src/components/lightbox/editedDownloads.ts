/**
 * Downloading an edited photo (photo editing): once its rendition is ready, the photo's full-size
 * URL answers the edited JPEG and `?original=1` the original file (to the owner only), so the owner
 * gets both, each under a name of its own. A photo without an edit downloads as it always did.
 */
import type { Photo } from "@librephotos/api-client";
import type { ParseKeys } from "i18next";
import { mediaUrl } from "../../api_client/media/mediaUrl";
import type { PhotoFile } from "../../api_client/media/savePhotoFile";

/**
 * Where a link labelled with the photo's file name points: the original file itself. For an edited
 * photo that takes `?original=1` (its owner's details are the only ones with `edit`); the plain
 * address answers the edit.
 */
export function originalHref(photo: Pick<Photo, "image_hash" | "edit">): string {
  const edited = photo.edit !== null && photo.edit !== undefined && photo.edit.rendition !== "none";
  return edited ? mediaUrl.originalPhoto(photo.image_hash) : mediaUrl.photo(photo.image_hash);
}

type NamedPhoto = Pick<Photo, "image_path" | "image_hash" | "file_variants">;

export function originalFileName(photo: NamedPhoto): string {
  const path = photo.file_variants?.find(variant => variant.is_main)?.path ?? photo.image_path[0];
  return path?.split(/[\\/]/).pop() || photo.image_hash;
}

export function originalFile(photo: NamedPhoto & Pick<Photo, "video">): PhotoFile {
  return { url: mediaUrl.originalPhoto(photo.image_hash), name: originalFileName(photo), video: photo.video };
}

/** The edited picture's file name: the original's name without its extension, "-edited.jpg" after it. */
export function editedFileName(photo: NamedPhoto): string {
  return `${stemOf(originalFileName(photo))}-edited.jpg`;
}

function stemOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

const COPIED_CONTAINERS = new Set([".mov", ".mkv", ".webm"]);

export function trimmedFileName(photo: NamedPhoto, exact: boolean): string {
  const name = originalFileName(photo);
  const stem = stemOf(name);
  const extension = name.slice(stem.length).toLowerCase();
  return `${stem}-trimmed${!exact && COPIED_CONTAINERS.has(extension) ? extension : ".mp4"}`;
}

/** What the lightbox offers to download of an edited photo; null for a photo without an edit. */
export type EditedDownloads = Readonly<{
  original: PhotoFile;
  /** The edited JPEG, or why it is not there yet (rendering) or at all (failed). */
  edited: Readonly<{ kind: "ready"; file: PhotoFile }> | Readonly<{ kind: "pending" | "failed" }>;
}>;

type EditedPhoto = NamedPhoto & Pick<Photo, "edit" | "video"> & Partial<Pick<Photo, "trim">>;

function editedFile(photo: EditedPhoto, version: number): PhotoFile {
  const url = `${mediaUrl.photo(photo.image_hash)}?v=${version}`;
  if (!photo.video) return { url, name: editedFileName(photo), video: false };
  return { url, name: trimmedFileName(photo, photo.trim?.exact === true), video: true };
}

export function editedDownloads(photo: EditedPhoto): EditedDownloads | null {
  const edit = photo.edit;
  if (!edit || edit.rendition === "none") return null;
  const original = originalFile(photo);
  switch (edit.rendition) {
    case "ready":
      return { original, edited: { kind: "ready", file: editedFile(photo, edit.version) } };
    case "pending":
    case "failed":
      return { original, edited: { kind: edit.rendition } };
  }
}

export function photoToGiveAway(photo: Photo): EditedDownloads["edited"] {
  const downloads = editedDownloads(photo);
  if (downloads) return downloads.edited;
  const original = originalFile(photo);
  return { kind: "ready", file: photo.video ? original : { ...original, url: mediaUrl.photo(photo.image_hash) } };
}

const WAITING_REASONS = {
  pending: "lightbox.original.reason.rendering",
  failed: "lightbox.download.editedFailed",
} as const satisfies Record<"pending" | "failed", ParseKeys>;

const TRIM_WAITING_REASONS = {
  pending: "lightbox.download.trimming",
  failed: "lightbox.download.trimFailed",
} as const satisfies Record<"pending" | "failed", ParseKeys>;

export function waitingReason(photo: Pick<Photo, "video">, kind: "pending" | "failed"): ParseKeys {
  return (photo.video ? TRIM_WAITING_REASONS : WAITING_REASONS)[kind];
}
