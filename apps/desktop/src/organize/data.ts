import {
  dismissDuplicateGroup,
  dismissedDuplicateGroups,
  duplicateCandidates,
  duplicateCopiesOf,
  formatGroupOf,
  localAssetByUri,
  stackMembersOf,
} from "@librephotos/local-db";
import { useCallback } from "react";
import { db } from "../db/database";
import { createLiveStore } from "../db/live";
import { phashGroups } from "../db/seams";
import { inTauri } from "../ipc";
import { fileOf, type LibraryFile } from "../library/api";
import { findDuplicates, type DuplicateGroup } from "./duplicates";

const ORGANIZE_TABLES = ["local_asset", "local_variant", "local_stack", "local_stack_member", "local_album_asset"];

export type LocalOrganize = {
  formats: LibraryFile[];
  copies: LibraryFile[];
  stack: { kind: string; members: LibraryFile[] } | null;
};

const NOTHING: LocalOrganize = { formats: [], copies: [], stack: null };

export async function localOrganize(path: string): Promise<LocalOrganize> {
  if (!inTauri) return NOTHING;
  const row = await localAssetByUri(db, path);
  if (!row) return NOTHING;
  const [formats, copies, members] = await Promise.all([
    formatGroupOf(db, row.id),
    row.md5 ? duplicateCopiesOf(db, row.id) : Promise.resolve([]),
    stackMembersOf(db, row.id),
  ]);
  const kind = members[0]?.stack_kind;
  return {
    formats: formats.length > 1 ? formats.map(fileOf) : [],
    copies: copies.map(fileOf),
    stack: kind !== undefined && members.length > 1 ? { kind, members: members.map(fileOf) } : null,
  };
}

const organizeStore = createLiveStore<LocalOrganize>(NOTHING, 4);

export function useLocalOrganize(path: string | null): LocalOrganize {
  const load = useCallback(() => (path ? localOrganize(path) : Promise.resolve(NOTHING)), [path]);
  return organizeStore.use(`organize:${path ?? ""}`, ORGANIZE_TABLES, load)[0];
}

export async function stackFiles(assetId: string): Promise<LibraryFile[]> {
  return (await stackMembersOf(db, assetId)).map(fileOf);
}

export type DuplicatesState = { groups: DuplicateGroup[]; dismissed: ReadonlySet<string> } | null;

export async function loadDuplicates(): Promise<{ groups: DuplicateGroup[]; dismissed: ReadonlySet<string> }> {
  if (!inTauri) return { groups: [], dismissed: new Set() };
  const [rows, dismissed] = await Promise.all([duplicateCandidates(db), dismissedDuplicateGroups(db)]);
  return { groups: await findDuplicates(rows, phashGroups), dismissed };
}

const duplicatesStore = createLiveStore<DuplicatesState>(null, 1);

export function useDuplicates(): [DuplicatesState, () => void] {
  return duplicatesStore.use("duplicates", [...ORGANIZE_TABLES, "local_duplicate_dismissal"], loadDuplicates);
}

export const dismissGroup = (key: string) => dismissDuplicateGroup(db, key);
