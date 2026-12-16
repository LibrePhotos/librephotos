import { describe, expect, it } from "vitest";
import type { LibraryFile, Memory } from "./api";
import { dayKey } from "./dates";
import { PHOTOS_PAGES, SWITCHER_GROUPS, addedDayKey, hasOrder, isFlatView, isPhotosPage, isTrashView, memoryDetails, memoryFiles, memoryTitle } from "./photosViews";

function file(name: string, takenMs: number, addedMs: number | null = null): LibraryFile {
  return {
    id: name,
    path: `/p/${name}`,
    name,
    size: 1,
    modifiedMs: 0,
    sidecarMs: null,
    kind: "image",
    width: null,
    height: null,
    takenMs,
    dated: true,
    inLibrary: true,
    remote: "unknown",
    md5: null,
    rating: 0,
    favorite: false,
    durationMs: null,
    addedMs,
    hidden: false,
    archived: false,
    trashedMs: null,
  };
}

describe("Photos views", () => {
  it("lists every view once in the switcher, in the web's order", () => {
    expect(SWITCHER_GROUPS.flat()).toEqual(["all", "undated", "nolocation", "recent", "memories", "hidden", "archived", "favorites", "videos", "screenshots", "documents"]);
    expect([...SWITCHER_GROUPS.flat(), "trash"].sort()).toEqual([...PHOTOS_PAGES].sort());
    expect(isPhotosPage("recent")).toBe(true);
    expect(isPhotosPage("trash")).toBe(true);
    expect(isPhotosPage("deleted")).toBe(false);
  });

  it("sorts every view but Recently added, and lists undated photos without day headers", () => {
    expect(hasOrder("recent")).toBe(false);
    expect(hasOrder("favorites")).toBe(true);
    expect(isFlatView("undated")).toBe(true);
    expect(isFlatView("all")).toBe(false);
    expect(isTrashView("trash")).toBe(true);
    expect(isTrashView("hidden")).toBe(false);
  });

  it("groups Recently added by the local day the file was added", () => {
    const added = new Date(2026, 11, 11, 23, 30).getTime();
    expect(addedDayKey(file("a", 0, added))).toBe(dayKey(Date.UTC(2026, 11, 11, 23, 30)));
    expect(addedDayKey(file("a", 0, null))).toBeNull();
  });

  it("names a memory like the web", () => {
    expect(memoryTitle({ type: "years_ago", date: "2024-12-10", yearsAgo: 2 })).toBe("2 years ago");
    expect(memoryTitle({ type: "years_ago", date: "2025-12-10", yearsAgo: 1 })).toBe("1 year ago");
    expect(memoryTitle({ type: "month_years_ago", date: "2019-08-01", yearsAgo: 7 })).toMatch(/2019/);
    expect(memoryDetails({ type: "years_ago", date: "2024-12-10" })).toMatch(/10/);
    expect(memoryDetails({ type: "month_years_ago", date: "2019-08-01" })).toBeNull();
  });

  it("shows the photos of all memories newest first", () => {
    const memory = (id: string, files: LibraryFile[]): Memory => ({
      id,
      type: "years_ago",
      yearsAgo: 1,
      date: "2025-12-11",
      count: files.length,
      cover: files[0] ?? file("x", 0),
      files,
    });
    const out = memoryFiles([memory("a", [file("old", 1), file("new", 3)]), memory("b", [file("mid", 2)])]);
    expect(out.map(f => f.name)).toEqual(["new", "mid", "old"]);
  });
});
