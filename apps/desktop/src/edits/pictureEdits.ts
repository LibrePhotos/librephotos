import { EditHistoryStep, EditRecipe, type PhotoEdit, type PhotoEditUpdate } from "@librephotos/api-client/core";
import {
  earlierLocalPhotoEdits,
  followLocalPhotoEdit,
  revertLocalPhotoEdits,
  savedLocalPhotoEdit,
  saveLocalPhotoEdit,
  shownLocalPhotoEdits,
  type LocalPhotoEditFile,
  type LocalPhotoEditRow,
  type SavedLocalPhotoEdit,
} from "@librephotos/local-db";
import { outputSize, type Size } from "@librephotos/photo-editor/engine/geometry";
import { isIdentity, toDense, toSparse, type Recipe } from "@librephotos/photo-editor/engine/recipe";
import { turnQuarter } from "@librephotos/photo-editor/crop/quarterTurn";
import { HISTORY_LIMIT } from "@librephotos/photo-editor/state/session";
import { db } from "../db/database";
import { createLiveStore } from "../db/live";
import { statPaths } from "../db/seams";
import { t } from "../i18n";
import { inTauri, rotateFile } from "../ipc";
import { changingFile, syncPath } from "../library/indexer";
import { isOfFile, md5OrNull } from "./movedEdits";
import { inPhotoLane } from "./photoLane";
import { linkAppWrite, shownEdit, type ShownEdits } from "./shownEdit";

const NO_EDIT: PhotoEditUpdate = { settings: { version: 1 }, history: [], history_cursor: -1 };
const History = EditHistoryStep.array();

type OnDisk = { path: string; file: LocalPhotoEditFile };

export type OpenedPictureEdit = { stamp: LocalPhotoEditFile; edit: PhotoEdit; earlier: Recipe | null };

export type SavedPictureEdit = SavedLocalPhotoEdit | { status: "fileChanged" };

const sameFile = (a: LocalPhotoEditFile, b: LocalPhotoEditFile): boolean => a.sizeBytes === b.sizeBytes && a.modifiedAt === b.modifiedAt;

async function onDisk(path: string): Promise<OnDisk> {
  const [entry] = await statPaths([path]);
  if (!entry) throw new Error(t("editErrors.notMedia", { path }));
  return { path: entry.path, file: { sizeBytes: entry.size, modifiedAt: entry.mtimeMs } };
}

const stampOf = (row: LocalPhotoEditRow): LocalPhotoEditFile => ({ sizeBytes: row.size_bytes, modifiedAt: row.modified_at });

const editOn = (photo: OnDisk): Promise<LocalPhotoEditRow | null> => savedLocalPhotoEdit(db, photo.path, photo.file);

function storedUpdate(row: LocalPhotoEditRow): PhotoEditUpdate {
  const settings = EditRecipe.parse(JSON.parse(row.recipe));
  return { settings, history: History.parse(JSON.parse(row.history)), history_cursor: row.history_cursor };
}

function asPhotoEdit(path: string, update: PhotoEditUpdate, version: number): PhotoEdit {
  const { settings, history, history_cursor } = update;
  return { photo_id: path, settings, history, history_cursor, version, rendition: "none", updated_at: null };
}

async function earlierEdit({ path, file }: OnDisk): Promise<LocalPhotoEditRow | null> {
  const found = await earlierLocalPhotoEdits(db, path, file);
  const here = found.find(e => e.uri === path) ?? null;
  const elsewhere = found.filter(e => e.uri !== path);
  if (elsewhere.length === 0) return here;
  const entries = await statPaths(elsewhere.map(e => e.uri));
  const left = elsewhere.filter((e, i) => entries[i]?.path !== e.uri || !isOfFile(e, entries[i]));
  const md5 = left.some(e => e.md5 !== null) ? await md5OrNull(path) : null;
  const ofThisFile = found.filter(e => e.uri === path || left.includes(e));
  const unknown = left.find(e => e.md5 === null && sameFile(stampOf(e), file));
  return ofThisFile.find(e => e.md5 !== null && e.md5 === md5) ?? here ?? unknown ?? null;
}

async function readPictureEdit(path: string): Promise<OpenedPictureEdit> {
  await syncPath(path);
  const photo = await onDisk(path);
  const row = await editOn(photo);
  if (row) return { stamp: photo.file, edit: asPhotoEdit(path, storedUpdate(row), row.version), earlier: null };
  const earlier = await earlierEdit(photo);
  return {
    stamp: photo.file,
    edit: asPhotoEdit(path, NO_EDIT, 0),
    earlier: earlier ? toDense(storedUpdate(earlier).settings) : null,
  };
}

export const openPictureEdit = (path: string): Promise<OpenedPictureEdit> => inPhotoLane(path, () => readPictureEdit(path));

function write(
  photo: OnDisk,
  md5: string | null,
  update: PhotoEditUpdate,
  baseVersion: number,
  size: Size | null,
): Promise<SavedLocalPhotoEdit> {
  return saveLocalPhotoEdit(db, {
    uri: photo.path,
    file: photo.file,
    md5,
    baseVersion,
    recipe: JSON.stringify(update.settings),
    history: JSON.stringify(update.history),
    historyCursor: update.history_cursor,
    width: size?.width ?? null,
    height: size?.height ?? null,
  });
}

export function savePictureEdit(
  path: string,
  opened: LocalPhotoEditFile,
  baseVersion: number,
  update: PhotoEditUpdate,
  fullSize: Size,
): Promise<SavedPictureEdit> {
  return inPhotoLane(path, async () => {
    const md5 = await md5OrNull(path);
    const photo = await onDisk(path);
    if (!sameFile(photo.file, opened)) return { status: "fileChanged" };
    return write(photo, md5, update, baseVersion, outputSize(toDense(update.settings).geometry, fullSize));
  });
}

export function revertPictureEdit(path: string): Promise<void> {
  return inPhotoLane(path, async () => revertLocalPhotoEdits(db, (await onDisk(path)).path));
}

export async function keepingPictureEdit<T>(path: string, changeFile: () => Promise<T>): Promise<T> {
  if (!inTauri) return changeFile();
  const photo = await onDisk(path);
  if (!(await editOn(photo))) return changeFile();
  return changingFile(path, changeFile, async () => {
    const { file } = await onDisk(path);
    if (sameFile(file, photo.file)) return;
    linkAppWrite(path, photo.file.modifiedAt, file.modifiedAt);
    await followLocalPhotoEdit(db, photo.path, photo.file, { ...file, md5: await md5OrNull(path) });
  });
}

type TurnedPicture = "turned" | "noEdit" | "refused";

async function turnEdit(path: string, clockwise: boolean): Promise<TurnedPicture> {
  if (!inTauri) return "noEdit";
  const photo = await onDisk(path);
  const row = await editOn(photo);
  if (!row) return "noEdit";
  const update = storedUpdate(row);
  const recipe = toDense(update.settings);
  if (isIdentity(recipe)) return "noEdit";
  const turned: Recipe = { ...recipe, geometry: turnQuarter(recipe.geometry, clockwise ? "right" : "left") };
  const settings = toSparse(turned);
  const step: EditHistoryStep = {
    action: "set",
    control: "geometry.orientation",
    value: turned.geometry.orientation,
    at: new Date().toISOString(),
    settings,
  };
  const history = [...update.history.slice(0, update.history_cursor + 1), step].slice(-HISTORY_LIMIT);
  const size = row.width && row.height ? { width: row.height, height: row.width } : null;
  const saved = await write(photo, row.md5, { settings, history, history_cursor: history.length - 1 }, row.version, size);
  return saved.status === "saved" ? "turned" : "refused";
}

export function turnPicture(path: string, clockwise: boolean): Promise<number | null> {
  return inPhotoLane(path, async () => {
    const turned = await turnEdit(path, clockwise);
    if (turned === "refused") throw new Error(t("editErrors.newerEdit"));
    return turned === "turned" ? null : keepingPictureEdit(path, () => rotateFile(path, clockwise));
  });
}

export async function savedPicture(path: string): Promise<{ file: LocalPhotoEditFile; recipe: string }> {
  const photo = await onDisk(path);
  const row = await editOn(photo);
  if (!row) throw new Error(t("editErrors.noEdit"));
  return { file: photo.file, recipe: row.recipe };
}

const SHOWN_GAP_MS = 200;
const shownStore = createLiveStore<ShownEdits | null>(null, 1, SHOWN_GAP_MS);

async function loadShown(): Promise<ShownEdits> {
  if (!inTauri) return new Map();
  return new Map(
    (await shownLocalPhotoEdits(db)).map(({ uri, recipe, width, height, modified_at }) => [
      uri,
      { modifiedMs: modified_at, edit: shownEdit(recipe, width, height) },
    ]),
  );
}

export function useShownEdits(): ShownEdits | null {
  return shownStore.use("shown", ["local_photo_edit"], loadShown)[0];
}
