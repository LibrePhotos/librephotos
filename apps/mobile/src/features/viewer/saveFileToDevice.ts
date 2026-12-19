import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library/legacy";
import { mediaHeaders, photoUrl, type Photo } from "@librephotos/api-client";
import { contentType } from "@/lib/download";
import { extensionForMime } from "@/features/selection/saveToDevice";

export type SaveVariant = "edited" | "original";

export type SaveOption = { variant: SaveVariant; waiting: "pending" | "failed" | null };

export function saveOptions(detail: Pick<Photo, "edit"> | null): SaveOption[] | null {
  const edit = detail?.edit;
  if (!edit || edit.rendition === "none") return null;
  return [
    { variant: "edited", waiting: edit.rendition === "ready" ? null : edit.rendition },
    { variant: "original", waiting: null },
  ];
}

export function variantUrl(
  serverAddress: string,
  imageHash: string,
  variant: SaveVariant,
  detail: Pick<Photo, "edit"> | null
): string {
  const base = photoUrl(serverAddress, imageHash);
  return variant === "original" ? `${base}?original=1` : `${base}?v=${detail?.edit?.version ?? 0}`;
}

export type SaveFileResult = "saved" | "permissionDenied" | "failed";

async function canWrite(): Promise<boolean> {
  const granular: MediaLibrary.GranularPermission[] = ["photo", "video"];
  const current = await MediaLibrary.getPermissionsAsync(true, granular);
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await MediaLibrary.requestPermissionsAsync(true, granular)).granted;
}

export async function saveFileToDevice(url: string, accessToken: string | null): Promise<SaveFileResult> {
  if (!(await canWrite())) return "permissionDenied";
  const cache = FileSystem.cacheDirectory;
  if (!cache) return "failed";
  const partial = `${cache}save-variant-${Date.now()}`;
  let named: string | null = null;
  try {
    const result = await FileSystem.downloadAsync(url, partial, { headers: mediaHeaders(accessToken) });
    if (result.status !== 200) return "failed";
    const extension = extensionForMime(contentType(result));
    if (!extension) return "failed";
    named = `${partial}.${extension}`;
    await FileSystem.moveAsync({ from: partial, to: named });
    await MediaLibrary.saveToLibraryAsync(named);
    return "saved";
  } catch {
    return "failed";
  } finally {
    await FileSystem.deleteAsync(partial, { idempotent: true }).catch(() => undefined);
    if (named) await FileSystem.deleteAsync(named, { idempotent: true }).catch(() => undefined);
  }
}
