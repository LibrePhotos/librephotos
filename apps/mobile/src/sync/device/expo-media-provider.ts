/**
 * Real {@link MediaProvider} backed by expo-media-library (SDK 57 `legacy`
 * entry — the stable getAssetsAsync/getAlbumsAsync API; the un-suffixed exports
 * throw at runtime in SDK 57). App-only: imported solely by sync/run, never by
 * the pure device-sync module or the Node tests.
 */
import { PermissionsAndroid, Platform, type Permission } from "react-native";
import * as MediaLibrary from "expo-media-library/legacy";
import { isRecord } from "@/lib/guards";
import { photoAccessOnly, readsLocation } from "./android-media-access";
import type {
  LocalMediaType,
  MediaAlbum,
  MediaAsset,
  MediaLocation,
  MediaPage,
  MediaPermission,
  MediaProvider,
  MediaQuery,
} from "./types";

function mapType(t: MediaLibrary.MediaTypeValue): LocalMediaType {
  return t === "video" || t === "pairedVideo" ? "video" : "image";
}

function mapAsset(a: MediaLibrary.Asset): MediaAsset {
  return {
    id: a.id,
    filename: a.filename,
    uri: a.uri,
    type: mapType(a.mediaType),
    width: a.width,
    height: a.height,
    creationTime: a.creationTime,
    modificationTime: a.modificationTime,
    duration: a.duration,
  };
}

function mapPermission(p: MediaLibrary.PermissionResponse): MediaPermission {
  const access = p.accessPrivileges ?? (p.granted ? "all" : "none");
  return { granted: p.granted, canAskAgain: p.canAskAgain, accessPrivileges: access };
}

function checkAndroid(permission: Permission): Promise<boolean> {
  return PermissionsAndroid.check(permission);
}

async function withLocation(p: MediaLibrary.PermissionResponse): Promise<MediaPermission> {
  if (Platform.OS !== "android") return mapPermission(p);
  const sdk = Number(Platform.Version);
  if (await readsLocation(checkAndroid, sdk)) return { ...mapPermission(p), location: true };
  const access = await photoAccessOnly(checkAndroid, sdk);
  return { granted: access !== "none", canAskAgain: p.canAskAgain, accessPrivileges: access, location: false };
}

const MEDIA_TYPES = [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video];

export const READ_PERMISSIONS: MediaLibrary.GranularPermission[] = ["photo", "video"];

const ASSET_NOT_FOUND = "ERR_ASSET_NOT_FOUND";

export type NextMediaObjects = {
  Asset: new (id: string) => { getCreationTime(): Promise<number | null>; getAlbums(): Promise<{ id: string }[]> };
  Album: new (id: string) => { getTitle(): Promise<string> };
};

async function albumExistsOnIos(albumId: string, nextObjects: () => Promise<NextMediaObjects>): Promise<boolean> {
  try {
    const { Album } = await nextObjects();
    await new Album(albumId).getTitle();
    return true;
  } catch {
    const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false });
    return albums.some((a) => a.id === albumId);
  }
}

function isGone(err: unknown): boolean {
  return isRecord(err) && err.code === ASSET_NOT_FOUND;
}

async function locateOnAndroid(
  assetId: string,
  albumIds: readonly string[],
  nextObjects: () => Promise<NextMediaObjects>
): Promise<MediaLocation | null> {
  let contentUri: string;
  try {
    contentUri = await MediaLibrary.getAssetContentUriAsync(assetId);
  } catch (err) {
    if (isGone(err)) return null;
    throw err;
  }
  const { Asset } = await nextObjects();
  const asset = new Asset(contentUri);
  const holding = (await asset.getAlbums()).map((a) => a.id);
  const created = await asset.getCreationTime();
  return {
    asset: created ? await listedAt(assetId, created) : null,
    inLibrary: /\/(images|video)\//.test(contentUri),
    albumIds: albumIds.filter((id) => holding.includes(id)),
  };
}

async function listedAt(assetId: string, created: number): Promise<MediaAsset | null> {
  let after: string | undefined;
  for (;;) {
    const page = await MediaLibrary.getAssetsAsync({
      first: 100,
      after,
      createdAfter: created - 1,
      createdBefore: created + 1,
      mediaType: MEDIA_TYPES,
      sortBy: [[MediaLibrary.SortBy.creationTime, true]],
    });
    const found = page.assets.find((a) => a.id === assetId);
    if (found) return mapAsset(found);
    if (!page.hasNextPage || page.assets.length === 0) return null;
    after = page.endCursor;
  }
}

async function locateOnIos(
  assetId: string,
  albumIds: readonly string[],
  nextObjects: () => Promise<NextMediaObjects>
): Promise<MediaLocation | null> {
  const { Asset } = await nextObjects();
  const asset = new Asset(`ph://${assetId}`);
  let created: number | null;
  try {
    created = await asset.getCreationTime();
  } catch (err) {
    if (isGone(err)) return null;
    throw err;
  }
  const { accessPrivileges } = mapPermission(await MediaLibrary.getPermissionsAsync(false, READ_PERMISSIONS));
  const holding = accessPrivileges === "all" ? (await asset.getAlbums()).map((a) => a.id) : null;
  const listed = created == null ? null : await listedAt(assetId, created);
  return {
    asset: listed,
    inLibrary: created == null || listed != null,
    albumIds: holding && albumIds.filter((id) => holding.includes(id)),
  };
}

export function createExpoMediaProvider(
  nextObjects: () => Promise<NextMediaObjects> = () => import("expo-media-library/next")
): MediaProvider {
  return {
    async getPermissions() {
      return withLocation(await MediaLibrary.getPermissionsAsync(false, READ_PERMISSIONS));
    },
    async requestPermissions() {
      return withLocation(await MediaLibrary.requestPermissionsAsync(false, READ_PERMISSIONS));
    },
    async getAlbums() {
      // `includeSmartAlbums` is deliberately OFF. iOS returns ~20 overlapping
      // smart albums (Recents, Favorites, Screenshots, Selfies, Live Photos, …)
      // whose assets are almost entirely the same photos; enumerating each one
      // made the first sync O(albums × assets) and froze the app on a real
      // device. The whole library is covered once by the synthetic
      // LIBRARY_ALBUM_ID pass in media-sync, so only user-created albums (which
      // is what per-album backup selection is actually for) are needed here.
      // The `isSmart` flag below is a second line of defence for platforms that
      // report smart albums anyway.
      const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false });
      return albums.map(
        (al): MediaAlbum => ({
          id: al.id,
          title: al.title,
          assetCount: al.assetCount,
          isSmart: al.type === "smartAlbum",
        })
      );
    },
    async getAssets(query: MediaQuery): Promise<MediaPage> {
      const page = await MediaLibrary.getAssetsAsync({
        first: query.first,
        after: query.after,
        album: query.albumId,
        createdAfter: query.createdAfter,
        mediaType: MEDIA_TYPES,
        sortBy: [[MediaLibrary.SortBy.creationTime, query.ascending ?? false]],
      });
      if (Platform.OS === "ios" && query.albumId != null && !(await albumExistsOnIos(query.albumId, nextObjects))) {
        throw new Error("the album was deleted while it was read");
      }
      return {
        assets: page.assets.map(mapAsset),
        endCursor: page.endCursor,
        hasNextPage: page.hasNextPage,
        totalCount: page.totalCount,
      };
    },
    async albumGone(albumId) {
      if (Platform.OS === "ios") return !(await albumExistsOnIos(albumId, nextObjects));
      const page = await MediaLibrary.getAssetsAsync({ first: 1, album: albumId, mediaType: MEDIA_TYPES });
      return page.totalCount === 0;
    },
    locate(assetId, albumIds) {
      const locateHere = Platform.OS === "ios" ? locateOnIos : locateOnAndroid;
      return locateHere(assetId, albumIds, nextObjects);
    },
    addChangeListener(listener: () => void) {
      return MediaLibrary.addListener(() => listener());
    },
  };
}
