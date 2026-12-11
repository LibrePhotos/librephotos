import {
  endpoints,
  type ApiClient,
  type DateRulesTest,
  type FileVariant,
  type GeocodeResult,
  type Photo,
  type PhotoCategory,
  type PhotoShare,
  type PhotoShareAction,
  type PhotoStackDetail,
} from "@librephotos/api-client/core";
import { clientFor } from "../edits/serverSync";
import { serverCall } from "../server/errors";
import { accountMatches, loadServerPhoto } from "./serverPhoto";
import { serverEntry, type ServerAccount, type ServerEntry, type ServerPhotoRef } from "./source";
import { shareWrites } from "./shareWrites";

export type Category = PhotoCategory;

export function accountOf(file: ServerEntry): ServerAccount {
  return { server: file.server.server, userId: file.server.userId };
}

function apiOf(file: ServerEntry): ApiClient {
  return clientFor(accountOf(file));
}

export function ownsPhoto(file: ServerEntry, photo: Pick<Photo, "owner">): boolean {
  return accountMatches(file) && photo.owner.id === file.server.userId;
}

export function linkedServerEntry(
  file: { kind: string; path: string } | null,
  imageHash: string | null | undefined,
  account: { server: string | null; userId: number | null },
): ServerEntry | null {
  if (!file || !imageHash || account.server === null || account.userId === null) return null;
  return serverEntry({ imageHash, video: file.kind === "video", date: null }, { server: account.server, userId: account.userId });
}

export function similarRefs(photo: Pick<Photo, "image_hash" | "similar_photos">): ServerPhotoRef[] {
  return photo.similar_photos
    .filter(p => p.image_hash !== photo.image_hash)
    .map(p => ({ imageHash: p.image_hash, video: p.type.includes("video"), date: null }));
}

export function stackRefs(stack: PhotoStackDetail): ServerPhotoRef[] {
  return stack.photos.map(p => ({ imageHash: p.image_hash, video: false, date: null }));
}

export type Variants = { formats: FileVariant[]; duplicates: string[] };

export function variantsOf(photo: Pick<Photo, "file_variants" | "image_path">): Variants {
  const all = photo.file_variants ?? [];
  const variantPaths = new Set(all.map(v => v.path));
  return {
    formats: all.filter(v => !v.is_main),
    duplicates: photo.image_path.slice(1).filter(p => !variantPaths.has(p)),
  };
}

const VARIANT_LABEL: Record<FileVariant["type"], string> = {
  image: "JPG",
  raw: "RAW",
  video: "VIDEO",
  metadata: "META",
  unknown: "FILE",
};

export function variantLabel(variant: Pick<FileVariant, "type">): string {
  return VARIANT_LABEL[variant.type];
}

export function fileNameOf(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export function categoryOf(photo: Pick<Photo, "is_screenshot" | "is_document">): Category {
  if (photo.is_screenshot) return "screenshot";
  if (photo.is_document) return "document";
  return "photo";
}

export async function setServerHidden(file: ServerEntry, hidden: boolean): Promise<void> {
  const { imageHash } = file.server;
  await serverCall(() => endpoints.setPhotosHidden(apiOf(file), [imageHash], hidden));
  void loadServerPhoto(file);
}

export async function setServerArchived(file: ServerEntry, archived: boolean): Promise<void> {
  const { imageHash } = file.server;
  await serverCall(() => endpoints.setPhotosArchived(apiOf(file), [imageHash], archived));
  void loadServerPhoto(file);
}

export async function setServerCategory(file: ServerEntry, category: Category | "auto"): Promise<void> {
  const { imageHash } = file.server;
  await serverCall(() => endpoints.setPhotosCategory(apiOf(file), [imageHash], category));
  void loadServerPhoto(file);
}

export type LocationSaved = { named: boolean };

export async function setServerLocation(file: ServerEntry, lat: number, lon: number): Promise<LocationSaved> {
  const { imageHash } = file.server;
  const answer = await serverCall(() => endpoints.updatePhoto(apiOf(file), imageHash, { exif_gps_lat: lat, exif_gps_lon: lon }));
  void loadServerPhoto(file);
  return { named: answer.geocoded !== false };
}

export function searchPlaces(file: ServerEntry, query: string): Promise<GeocodeResult[]> {
  return serverCall(() => endpoints.searchGeocode(apiOf(file), query));
}

export async function placeAt(file: ServerEntry, lat: number, lon: number): Promise<string | null> {
  const answer = await serverCall(() => endpoints.reverseGeocode(apiOf(file), lat, lon));
  return answer.enabled ? answer.place : null;
}

export function shareServerPhoto(
  file: ServerEntry,
  photoId: string,
  action: PhotoShareAction,
  expiresAt?: string | null,
): Promise<PhotoShare> {
  const key = `${file.server.server}|${file.server.userId}|${photoId}`;
  const send = (onlyIfOpen: boolean) => () =>
    serverCall(() => endpoints.setPhotoShareLink(apiOf(file), photoId, action, expiresAt, onlyIfOpen));
  if (action === "disable") return shareWrites.close(key, send(false));
  if (action === "enable" && expiresAt === undefined) return shareWrites.open(key, send(false));
  return shareWrites.change(key, action, send(true));
}

export function testDateRules(file: ServerEntry, photoId: string): Promise<DateRulesTest> {
  return serverCall(() => endpoints.fetchDateRulesTest(apiOf(file), photoId));
}

export async function findSimilar(file: ServerEntry, photoId: string): Promise<ServerPhotoRef[]> {
  const found = await serverCall(() => endpoints.searchPhotos(apiOf(file), "", false, { similar_to: photoId }));
  return found.photosFlat
    .filter(p => p.image_hash !== file.server.imageHash)
    .map(p => ({ imageHash: p.image_hash, video: p.type === "video", date: p.date ?? null }));
}
