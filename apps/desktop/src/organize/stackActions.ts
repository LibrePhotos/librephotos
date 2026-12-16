import { formatGroupOf, stackMembersOf } from "@librephotos/local-db";
import { db } from "../db/database";
import { fileOf, type LibraryFile } from "../library/api";

type Stacked = Pick<LibraryFile, "id" | "path" | "stack" | "rawVariants">;

const hasMore = (file: Stacked) => file.stack != null || (file.rawVariants ?? 0) > 0;

export async function expandStacked<T extends Stacked>(files: readonly T[], membersOf: (file: T) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  const seen = new Set<string>();
  const add = (file: T) => {
    if (seen.has(file.path)) return;
    seen.add(file.path);
    out.push(file);
  };
  for (const file of files) {
    if (!hasMore(file)) {
      add(file);
      continue;
    }
    const members = await membersOf(file);
    if (members.length === 0) add(file);
    for (const m of members) add(m);
  }
  return out;
}

async function membersOf(file: LibraryFile): Promise<LibraryFile[]> {
  const frames = file.stack ? (await stackMembersOf(db, file.id)).map(fileOf) : [file];
  const out: LibraryFile[] = [];
  for (const frame of frames) {
    if ((frame.rawVariants ?? 0) > 0) out.push(...(await formatGroupOf(db, frame.id)).map(fileOf));
    else out.push(frame);
  }
  return out;
}

export const withStacked = (files: readonly LibraryFile[]): Promise<LibraryFile[]> => expandStacked(files, membersOf);
