import type { MovieDocument, MovieExport } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { createMovieAutosave, type SaveOutcome } from "../persistence/movieAutosave";
import { closeFailure, exportEnded, saveForExport, showsFailureOnOpen } from "./exportFlow";

const doc = (aspect: MovieDocument["aspect"]): MovieDocument => ({
  version: 1,
  aspect,
  clips: [],
  titles: [],
  music: null,
});

const exported = (state: MovieExport["state"], job: string | null = "j1"): MovieExport => ({
  state,
  progress: 0,
  photo_id: null,
  image_hash: null,
  error: state === "failed" ? "The clip file is gone." : null,
  job_id: job,
  version: 2,
});

describe("export flow", () => {
  it("shows a failed export when the movie opens until it is closed", () => {
    expect(showsFailureOnOpen(exported("failed"), [])).toBe(true);
    const closed = closeFailure(exported("failed"), []);
    expect(showsFailureOnOpen(exported("failed"), closed)).toBe(false);
    expect(showsFailureOnOpen(exported("failed", "j2"), closed)).toBe(true);
  });

  it("shows nothing on open for other export states", () => {
    expect(showsFailureOnOpen(exported("cancelled"), [])).toBe(false);
    expect(showsFailureOnOpen(exported("done"), [])).toBe(false);
    expect(showsFailureOnOpen(exported("running"), [])).toBe(false);
  });

  it("remembers only failed exports and keeps the list short", () => {
    expect(closeFailure(exported("done"), [])).toEqual([]);
    const many = Array.from({ length: 60 }, (_, index) => `old${index}`);
    const closed = closeFailure(exported("failed"), many);
    expect(closed).toHaveLength(50);
    expect(closed.at(-1)).toBe("j1");
  });

  it("announces the end of an export it saw running, done or failed", () => {
    expect(exportEnded("running", "done")).toBe(true);
    expect(exportEnded("queued", "failed")).toBe(true);
    expect(exportEnded("running", "cancelled")).toBe(true);
    expect(exportEnded("done", "done")).toBe(false);
    expect(exportEnded("none", "queued")).toBe(false);
  });

  it("names the version of the document the save stored, not the one the button saw", async () => {
    let version = 3;
    const autosave = createMovieAutosave({
      version,
      save: async (): Promise<SaveOutcome> => ({ kind: "saved", version: ++version }),
      setTimer: () => 0,
      clearTimer: () => undefined,
    });
    autosave.edit({ title: "Sea", document: doc("1:1") });
    const saved = await saveForExport(autosave, doc("16:9"));
    expect(saved).toEqual({ baseVersion: 4, document: doc("1:1") });
  });

  it("refuses when the save fails", async () => {
    const autosave = createMovieAutosave({
      version: 1,
      save: async (): Promise<SaveOutcome> => ({ kind: "failed", code: "network" }),
      setTimer: () => 0,
      clearTimer: () => undefined,
    });
    autosave.edit({ title: "Sea", document: doc("1:1") });
    expect(await saveForExport(autosave, doc("16:9"))).toBeNull();
  });
});
