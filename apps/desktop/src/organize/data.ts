import {
  dismissDuplicateGroup,
  dismissedDuplicateGroups,
  duplicateCandidates,
  duplicateCopiesOf,
  formatGroupOf,
  localAssetByUri,
  stackMembersOf,
} from "@librephotos/local-db";
import { useCallback, useEffect, useState } from "react";
import { db, hub } from "../db/database";
import { createLiveStore } from "../db/live";
import { phashGroups } from "../db/seams";
import { inTauri } from "../ipc";
import { fileOf, type LibraryFile } from "../library/api";
import { dismissalKeys, dismissedGroups, findDuplicates, type DuplicateGroup } from "./duplicates";
import { settledLoader } from "./settledLoader";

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
  const [rows, keys] = await Promise.all([duplicateCandidates(db), dismissedDuplicateGroups(db)]);
  const groups = await findDuplicates(rows, phashGroups);
  return { groups, dismissed: dismissedGroups(groups, keys) };
}

const DUPLICATES_TIMING = { quietMs: 2000, maxWaitMs: 15000 };
let duplicates: DuplicatesState = null;
const duplicateListeners = new Set<(state: DuplicatesState) => void>();
let duplicatesWatch: (() => void) | null = null;

function watchDuplicates(): () => void {
  const loader = settledLoader(
    loadDuplicates,
    DUPLICATES_TIMING,
    value => {
      duplicates = value;
      for (const l of duplicateListeners) l(value);
    },
    (e: unknown) => console.warn("[duplicates]", e),
  );
  const unwatchFiles = hub.watch(ORGANIZE_TABLES, () => loader.poke());
  const unwatchDismissals = hub.watch(["local_duplicate_dismissal"], () => loader.now());
  loader.now();
  return () => {
    unwatchFiles();
    unwatchDismissals();
    loader.stop();
  };
}

export function useDuplicates(): DuplicatesState {
  const [state, setState] = useState<DuplicatesState>(duplicates);
  useEffect(() => {
    duplicateListeners.add(setState);
    duplicatesWatch ??= watchDuplicates();
    setState(duplicates);
    return () => {
      duplicateListeners.delete(setState);
      if (duplicateListeners.size === 0) {
        duplicatesWatch?.();
        duplicatesWatch = null;
      }
    };
  }, []);
  return state;
}

export const dismissGroup = (group: DuplicateGroup) => dismissDuplicateGroup(db, dismissalKeys(group, Date.now().toString(36)));
