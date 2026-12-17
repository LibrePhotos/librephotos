import type { MovieDocument } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { createMovieAutosave, type SaveOutcome } from "../persistence/movieAutosave";
import { exportEnded, saveForExport } from "./exportFlow";

const doc = (aspect: MovieDocument["aspect"]): MovieDocument => ({
  version: 1,
  aspect,
  clips: [],
  titles: [],
  music: null,
});

describe("export flow", () => {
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
