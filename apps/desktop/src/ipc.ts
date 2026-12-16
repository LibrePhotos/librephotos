import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { t } from "./i18n";
import { isWindows } from "./os";

export type PictureEdit = { recipe: string; width: number | null; height: number | null };
export type FileKind = "image" | "raw" | "video";
export type ServerMedia = { imageHash: string; server: string; userId: number; thumb: string; screen: string; full: string };
export type FileEntry = {
  path: string;
  name: string;
  size: number;
  modifiedMs: number;
  sidecarMs?: number | null;
  kind: FileKind;
  server?: ServerMedia;
  edit?: PictureEdit | null;
};
export type FolderListing = { folder: string; files: FileEntry[]; index: number; limited: boolean };
export type ImageInfo = {
  path: string;
  name: string;
  size: number;
  modifiedMs: number;
  format: string;
  width: number | null;
  height: number | null;
  takenAt: string | null;
  cameraMake: string | null;
  cameraModel: string | null;
  lens: string | null;
  exposure: string | null;
  fNumber: string | null;
  iso: number | null;
  focalLength: string | null;
  gps: { lat: number; lon: number } | null;
  extra: [string, string][];
  rating: number | null;
  caption: string | null;
  keywords: string[];
  sidecar: string | null;
  sidecarMs: number | null;
  writableInFile: boolean;
  durationMs: number | null;
  videoCodec: string | null;
  unread: Unread | null;
};
export type Unread = "file" | "sidecar";
export type Seen = { modifiedMs: number; sidecarMs: number | null };
export type LatLon = { lat: number; lon: number };
export type MetadataEdits = { rating?: number; caption?: string; keywords?: string[]; takenAt?: string; location?: LatLon | null };
export type Place = {
  town: string;
  subregion: string;
  region: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  distanceKm: number;
};
export type WriteTarget = "sidecar" | "file";
export type WriteOutcome = { modifiedMs: number; sidecar: string | null; sidecarMs: number | null; wroteFile: boolean };
export type ImageKind = "thumb" | "screen" | "full";
export type ImagePriority = "high" | "low";
export type TileInfo = { width: number; height: number; tileSize: number; levels: number };

export const inTauri = isTauri();

const schemeBase = () => (isWindows ? "http://lpview.localhost" : "lpview://localhost");

declare global {
  var lpVideoBase: string | undefined;
}

const videoBase = () => globalThis.lpVideoBase ?? schemeBase();

export function remoteMediaUrl(src: string, base = schemeBase()): string {
  return `${base}/remote?src=${encodeURIComponent(src)}`;
}

export function serverVideoConverting(src: string): Promise<boolean> {
  if (!inTauri) return Promise.resolve(false);
  return invoke<boolean>("server_video_converting", { src }).catch(() => false);
}

export type VideoPlayer =
  | { state: "ready"; seconds: number | null }
  | { state: "missing" | "incomplete"; install: string | null }
  | { state: "broken" };

export function videoPlayer(file: FileEntry): Promise<VideoPlayer> {
  if (!inTauri) return Promise.resolve({ state: "broken" });
  return invoke<VideoPlayer>("video_player", file.server ? { src: file.server.full } : { path: file.path });
}

export function convertedVideoUrl(file: FileEntry, from: number, turn: string): string {
  const q = new URLSearchParams(file.server ? { src: file.server.full } : { path: file.path });
  q.set("from", from.toFixed(3));
  q.set("turn", turn);
  return `${videoBase()}/convert?${q.toString()}`;
}

export async function tellVideoPlayed(turn: string, bytes: number): Promise<void> {
  const q = new URLSearchParams({ turn, played: String(bytes) });
  await fetch(`${videoBase()}/played?${q.toString()}`, { mode: "no-cors" });
}

export type SaveOriginal = { server: string; userId: number; imageHash: string; name: string };

export function saveServerOriginal(request: SaveOriginal): Promise<number | null> {
  if (!inTauri) return Promise.reject(new Error(t("errors.desktopOnly")));
  return invoke<number | null>("server_save_original", { request });
}

export function imageUrl(file: FileEntry, kind: ImageKind, w = 0, h = 0, priority: ImagePriority = "high"): string {
  const base = file.kind === "video" && kind === "full" ? videoBase() : schemeBase();
  if (file.server) return remoteMediaUrl(file.server[kind], base);
  if (!inTauri) return mockImageUrl(file, kind);
  const q = new URLSearchParams({ path: file.path, v: String(file.modifiedMs) });
  if (kind === "screen") {
    q.set("w", String(Math.round(w)));
    q.set("h", String(Math.round(h)));
  }
  if (priority !== "high") q.set("p", priority);
  if (file.edit) q.set("edit", file.edit.recipe);
  return `${base}/${kind}?${q.toString()}`;
}

let editSourcesAsked = 0;

export async function editSource(path: string): Promise<ArrayBuffer> {
  const query = new URLSearchParams({ path, n: String(++editSourcesAsked) });
  const response = await fetch(`${schemeBase()}/edit-source?${query.toString()}`);
  if (!response.ok) throw new Error(await response.text());
  return response.arrayBuffer();
}

export function giveUpEditSources(): void {
  if (inTauri) void invoke("edit_source_give_up", { upTo: editSourcesAsked }).catch(() => undefined);
}

export function giveUpEditedPicture(url: string): void {
  if (!inTauri) return;
  const { pathname, search } = new URL(url);
  void invoke("edited_give_up", { kind: pathname.slice(1), query: search.slice(1) }).catch(() => undefined);
}

export function exportEdited(
  path: string,
  stamp: { modifiedMs: number; size: number },
  recipe: string,
  details: MetadataEdits,
): Promise<string> {
  if (!inTauri) return Promise.reject(new Error(t("errors.desktopOnly")));
  return invoke<string>("export_edited", { path, edit: recipe, details, modifiedMs: stamp.modifiedMs, size: stamp.size });
}

export function tileUrl(file: FileEntry, level: number, x: number, y: number): string {
  const base = schemeBase();
  const q = new URLSearchParams({
    path: file.path,
    v: String(file.modifiedMs),
    level: String(level),
    x: String(x),
    y: String(y),
  });
  return `${base}/tile?${q.toString()}`;
}

export type MapOwner = "library" | "picker";

export function mapTileUrl(z: number, x: number, y: number, owner?: MapOwner, attempt = 0): string {
  if (!inTauri) return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  const query = [owner ? `map=${owner}` : "", attempt > 0 ? `attempt=${attempt}` : ""].filter(Boolean).join("&");
  return `${schemeBase()}/osm/${z}/${x}/${y}.png${query ? `?${query}` : ""}`;
}

export function wantMapTiles(owner: MapOwner, tiles: readonly { z: number; x: number; y: number }[]): void {
  if (!inTauri) return;
  invoke("map_tiles_wanted", { owner, tiles: tiles.map(t => [t.z, t.x, t.y]) }).catch(() => undefined);
}

export async function tileInfo(path: string): Promise<TileInfo | null> {
  return inTauri ? invoke<TileInfo | null>("tile_info", { path }) : null;
}

export async function tileRelease(path: string): Promise<void> {
  if (inTauri) await invoke("tile_release", { path });
}

export async function initialPath(): Promise<string | null> {
  if (inTauri) return invoke<string | null>("initial_path");
  return mockParams.has("empty") ? null : (mockFiles[2]?.path ?? null);
}

export async function listFolder(path: string): Promise<FolderListing> {
  return inTauri ? invoke<FolderListing>("list_folder", { path }) : mockListing(path);
}

export async function imageInfo(path: string): Promise<ImageInfo> {
  return inTauri ? invoke<ImageInfo>("image_info", { path }) : mockInfo(path);
}

export async function writeMetadata(path: string, edits: MetadataEdits, target: WriteTarget, seen: Seen | null = null): Promise<WriteOutcome> {
  if (inTauri) return invoke<WriteOutcome>("write_metadata", { path, edits, target, seen });
  const known = mockEdits.get(path) ?? {};
  mockEdits.set(path, { ...known, ...edits });
  return { modifiedMs: mockFiles.find(f => f.path === path)?.modifiedMs ?? 0, sidecar: `${path}.xmp`, sidecarMs: null, wroteFile: false };
}

const MOCK_PLACE: Place = { town: "Berlin", subregion: "", region: "Berlin", country: "Germany", countryCode: "DE", lat: 52.52437, lon: 13.41053, distanceKm: 1.5 };

export function placesLookup(points: readonly LatLon[]): Promise<(Place | null)[]> {
  if (inTauri) return invoke<(Place | null)[]>("places_lookup", { points });
  return Promise.resolve(points.map(p => (Math.abs(p.lat - MOCK_PLACE.lat) < 0.5 && Math.abs(p.lon - MOCK_PLACE.lon) < 0.5 ? MOCK_PLACE : null)));
}

export function placesSearch(query: string, limit: number): Promise<Place[]> {
  if (inTauri) return invoke<Place[]>("places_search", { query, limit });
  return Promise.resolve(MOCK_PLACE.town.toLowerCase().startsWith(query.trim().toLowerCase()) ? [MOCK_PLACE] : []);
}

export function placesVersion(): Promise<string> {
  if (inTauri) return invoke<string>("places_version");
  return Promise.resolve("mock");
}

export type PackState = "unavailable" | "absent" | "downloading" | "ready" | "failed";
export type PackStatus = { id: string; state: PackState; done: number; total: number; error: string | null; needsRestart: boolean };
export type SmartInfo = { model: string; thingsVersion: string };
export type EmbedItem = { id: string; path: string; embedding: string | null };
export type EmbedOutcome = "done" | "failed" | "retry";
export type EmbedReply = { onBattery: boolean; results: { id: string; outcome: EmbedOutcome; embedding: string | null; things: string[] }[] };
export type Scored = { id: string; score: number };

const MOCK_PACK_SIZES: Readonly<Record<string, number>> = { "smart-search": 608_351_196, "text-in-pictures": 38_090_000 };

const mockPack = (id: string, state: PackState): PackStatus => ({
  id,
  state,
  done: 0,
  total: MOCK_PACK_SIZES[id] ?? 0,
  error: null,
  needsRestart: false,
});

export function mlPackStatus(id: string): Promise<PackStatus | null> {
  if (inTauri) return invoke<PackStatus | null>("ml_pack_status", { id });
  return Promise.resolve(id in MOCK_PACK_SIZES ? mockPack(id, "absent") : null);
}

export function mlPackInstall(id: string): Promise<PackStatus> {
  if (inTauri) return invoke<PackStatus>("ml_pack_install", { id });
  return Promise.resolve(mockPack(id, "downloading"));
}

export function mlPackCancel(id: string): Promise<boolean> {
  return inTauri ? invoke<boolean>("ml_pack_cancel", { id }) : Promise.resolve(false);
}

export async function mlPackRemove(id: string): Promise<void> {
  if (inTauri) await invoke("ml_pack_remove", { id });
}

export async function onPackStatus(handler: (status: PackStatus) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => undefined;
  return listen<PackStatus>("ml://pack", event => handler(event.payload));
}

export function smartInfo(): Promise<SmartInfo> {
  if (inTauri) return invoke<SmartInfo>("smart_info");
  return Promise.resolve({ model: "mock", thingsVersion: "mock" });
}

export function smartEmbed(items: readonly EmbedItem[]): Promise<EmbedReply> {
  if (inTauri) return invoke<EmbedReply>("smart_embed", { items });
  return Promise.reject(new Error(t("errors.desktopOnly")));
}

export async function smartRelease(): Promise<void> {
  if (inTauri) await invoke("smart_release");
}

export type TextItem = { id: string; path: string };
export type TextFound = { text: string; blocks: { text: string; box: [number, number][] }[]; textArea: number };
export type TextReply = { onBattery: boolean; results: { id: string; outcome: EmbedOutcome; found: TextFound | null }[] };

export function textModel(): Promise<string> {
  return inTauri ? invoke<string>("text_model") : Promise.resolve("mock");
}

export function textRead(items: readonly TextItem[]): Promise<TextReply> {
  if (inTauri) return invoke<TextReply>("text_read", { items });
  return Promise.reject(new Error(t("errors.desktopOnly")));
}

export async function textRelease(): Promise<void> {
  if (inTauri) await invoke("text_release");
}

export function smartSearch(query: string): Promise<Scored[]> {
  return inTauri ? invoke<Scored[]>("smart_search", { query }) : Promise.resolve([]);
}

export function smartSimilar(id: string): Promise<Scored[]> {
  return inTauri ? invoke<Scored[]>("smart_similar", { id }) : Promise.resolve([]);
}

export async function openExternal(url: string): Promise<void> {
  if (inTauri) await invoke("open_external", { url });
  else window.open(url, "_blank", "noopener");
}

export async function openServerPage(path: string): Promise<void> {
  if (inTauri) await invoke("server_open_web", { path });
  else window.open(path, "_blank", "noopener");
}

export async function trashFile(path: string): Promise<void> {
  if (inTauri) await invoke("trash_file", { path });
}

export async function withoutRecycleBin(paths: readonly string[]): Promise<string[]> {
  if (!inTauri || paths.length === 0) return [];
  return invoke<string[]>("without_recycle_bin", { paths });
}

export async function rotateFile(path: string, clockwise: boolean): Promise<number> {
  if (inTauri) return invoke<number>("rotate_file", { path, clockwise });
  mockRotation.set(path, ((mockRotation.get(path) ?? 0) + (clockwise ? 1 : 3)) % 4);
  return Date.now();
}

export async function revealInFolder(path: string): Promise<void> {
  if (inTauri) await invoke("reveal_in_folder", { path });
}

export async function copyImage(path: string, edit: string | null): Promise<void> {
  if (inTauri) await invoke("copy_image", { path, edit });
}

export function setNativeLanguage(language: string): Promise<void> {
  return inTauri ? invoke<null>("set_language", { language }).then(() => undefined) : Promise.resolve();
}

export async function prewarmThumbs(paths: string[]): Promise<number> {
  return inTauri ? invoke<number>("prewarm_thumbs", { paths }) : 0;
}

export async function chooseDefaultViewer(): Promise<boolean> {
  if (!inTauri) throw new Error(t("errors.desktopOnly"));
  return invoke<boolean>("choose_default_viewer");
}

export async function missingDecoder(path: string): Promise<string | null> {
  return inTauri ? invoke<string | null>("missing_decoder", { path }) : null;
}

export async function rememberFolder(path: string): Promise<boolean> {
  return inTauri ? invoke<boolean>("remember_folder", { path }) : false;
}

export async function clearThumbnailCache(): Promise<number> {
  return inTauri ? invoke<number>("clear_cache") : 0;
}

export async function onOpenRequest(handler: (path: string) => void): Promise<UnlistenFn> {
  if (!inTauri) return () => undefined;
  return listen<{ path: string }>("viewer://open", event => handler(event.payload.path));
}

const mockParams = new URLSearchParams(inTauri ? "" : window.location.search);
const MOCK_COUNT = mockParams.has("big") ? 2000 : 40;
const mockRotation = new Map<string, number>();
const mockEdits = new Map<string, MetadataEdits>();

function mockName(i: number): string {
  const ext = i === 19 ? "mp4" : i === 12 ? "jxl" : i % 7 === 3 ? "heic" : i % 11 === 5 ? "cr3" : "jpg";
  return `IMG_${String(i + 1).padStart(4, "0")}.${ext}`;
}

const mockFiles: FileEntry[] = Array.from({ length: MOCK_COUNT }, (_, i) => {
  const name = mockName(i);
  return {
    path: `C:\\mock\\${name}`,
    name,
    size: 2_000_000 + i * 37_123,
    modifiedMs: 1_700_000_000_000 + i * 86_400_000,
    kind: name.endsWith(".cr3") ? "raw" : name.endsWith(".mp4") ? "video" : "image",
  };
});

function mockListing(path: string): FolderListing {
  const index = Math.max(0, mockFiles.findIndex(f => f.path === path));
  return { folder: "C:\\mock", files: mockFiles, index, limited: mockParams.has("limited") };
}

function mockSize(i: number): [number, number] {
  return i % 5 === 2 ? [3000, 4000] : [6000, 4000];
}

function mockImageUrl(file: FileEntry, kind: ImageKind): string {
  if (file.name.endsWith(".jxl") || file.kind === "video") return "data:image/png;base64,AAAA";
  const i = mockFiles.findIndex(f => f.path === file.path);
  const hue = (i * 47) % 360;
  const [w0, h0] = mockSize(i);
  const scale = kind === "thumb" ? 320 / Math.max(w0, h0) : 1;
  const [w, h] = [Math.round(w0 * scale), Math.round(h0 * scale)];
  const turns = mockRotation.get(file.path) ?? 0;
  const [ow, oh] = turns % 2 ? [h, w] : [w, h];
  const label = `${file.name} (${kind})`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ow}" height="${oh}" viewBox="0 0 ${ow} ${oh}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},60%,45%)"/><stop offset="1" stop-color="hsl(${(hue + 80) % 360},60%,20%)"/></linearGradient></defs>
<g transform="translate(${ow / 2} ${oh / 2}) rotate(${turns * 90}) translate(${-w / 2} ${-h / 2})">
<rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.7}" cy="${h * 0.3}" r="${h * 0.12}" fill="hsl(${(hue + 180) % 360},80%,70%)"/>
<text x="${w / 2}" y="${h * 0.55}" font-size="${h / 14}" font-family="sans-serif" fill="white" text-anchor="middle">${label}</text></g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function mockInfo(path: string): ImageInfo {
  const i = Math.max(0, mockFiles.findIndex(m => m.path === path));
  const f = mockFiles[i];
  if (!f) throw new Error(t("errors.mockEmpty"));
  const [w0, h0] = mockSize(i);
  const [width, height] = (mockRotation.get(path) ?? 0) % 2 ? [h0, w0] : [w0, h0];
  return {
    path: f.path,
    name: f.name,
    size: f.size,
    modifiedMs: f.modifiedMs,
    format: f.kind === "raw" ? "Canon CR3" : f.name.endsWith(".heic") ? "HEIC" : "JPEG",
    width,
    height,
    takenAt: mockEdits.get(path)?.takenAt || new Date(f.modifiedMs).toISOString().slice(0, 19),
    cameraMake: "Canon",
    cameraModel: "EOS R6",
    lens: "RF 35mm F1.8 MACRO IS STM",
    exposure: "1/250 s",
    fNumber: "f/2.8",
    iso: 400,
    focalLength: "35 mm",
    gps: mockEdits.get(path)?.location === undefined ? { lat: 52.52, lon: 13.405 } : (mockEdits.get(path)?.location ?? null),
    extra: [["Flash", "Off"]],
    rating: mockEdits.get(path)?.rating ?? null,
    caption: mockEdits.get(path)?.caption || null,
    keywords: mockEdits.get(path)?.keywords ?? [],
    sidecar: mockEdits.has(path) ? `${path}.xmp` : null,
    sidecarMs: null,
    writableInFile: f.name.endsWith(".jpg"),
    durationMs: f.kind === "video" ? 12_000 : null,
    videoCodec: f.kind === "video" ? "h264" : null,
    unread: null,
  };
}
