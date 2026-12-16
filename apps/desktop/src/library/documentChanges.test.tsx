import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LibraryView } from "./api";
import { NO_LIBRARY_FILTER } from "./viewOptions";

const fake = vi.hoisted(() => ({ watches: new Set<{ tables: readonly string[]; run: () => void }>(), loads: 0 }));

vi.mock("../db/database", () => ({
  db: {},
  hub: {
    watch: (tables: readonly string[], run: () => void) => {
      const watch = { tables, run };
      fake.watches.add(watch);
      return () => fake.watches.delete(watch);
    },
  },
}));
vi.mock("./api", () => ({
  libraryFiles: async () => {
    fake.loads++;
    return [];
  },
}));
vi.mock("./indexer", () => ({ onLibraryProgress: () => () => undefined }));
vi.mock("../server/backup", () => ({ backupStats: () => ({}), onBackupChange: () => () => undefined }));
vi.mock("../server/session", () => ({ onSessionChange: () => () => undefined }));

const { useLibraryFiles } = await import("./hooks");

function Files({ photos }: { photos: LibraryView["photos"] }) {
  useLibraryFiles(null, { photos, order: "newest", filter: NO_LIBRARY_FILTER });
  return null;
}

let root: Root;

const write = (table: string) =>
  act(async () => {
    for (const { tables, run } of [...fake.watches]) if (tables.includes(table)) run();
  });

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  fake.loads = 0;
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

it("reloads the Documents view while documents are found, at most every 10 seconds", async () => {
  await act(async () => root.render(<Files photos="documents" />));
  expect(fake.loads).toBe(1);
  for (let i = 0; i < 5; i++) await write("local_document");
  expect(fake.loads).toBe(2);
  await act(async () => vi.advanceTimersByTimeAsync(10_000));
  expect(fake.loads).toBe(3);
  await write("local_asset");
  expect(fake.loads).toBe(4);
});

it("leaves the other views alone", async () => {
  await act(async () => root.render(<Files photos="all" />));
  await write("local_document");
  expect(fake.loads).toBe(1);
});
