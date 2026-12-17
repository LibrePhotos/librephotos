import { ApiError } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { autosaveReducer, initialAutosave, statusOf } from "./autosaveState";
import { createMovieAutosave, type MovieDraft, type SaveOutcome } from "./movieAutosave";
import { outcomeOfError, saveWith } from "./saveOutcome";

const draft = (title: string): MovieDraft => ({
  title,
  document: { version: 1, aspect: "16:9", clips: [], titles: [], music: null },
});

type Call = { draft: MovieDraft; base: number; answer: (outcome: SaveOutcome) => void };

function setup() {
  const calls: Call[] = [];
  const timers = new Map<number, () => void>();
  let next = 1;
  const autosave = createMovieAutosave({
    version: 4,
    save: (sent, base) => new Promise(resolve => calls.push({ draft: sent, base, answer: resolve })),
    setTimer: callback => {
      timers.set(next, callback);
      return next++;
    },
    clearTimer: handle => timers.delete(handle),
  });
  const fire = () => {
    const pending = [...timers.values()];
    timers.clear();
    for (const callback of pending) callback();
  };
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const status = () => statusOf(autosave.state.get());
  return { autosave, calls, timers, fire, settle, status };
}

describe("autosave", () => {
  it("debounces edits into one save with the base version", async () => {
    const { autosave, calls, fire, settle, status } = setup();
    expect(status()).toBe("saved");
    autosave.edit(draft("a"));
    autosave.edit(draft("ab"));
    expect(status()).toBe("unsaved");
    expect(calls).toHaveLength(0);
    fire();
    expect(status()).toBe("saving");
    expect(calls.map(call => [call.draft.title, call.base])).toEqual([["ab", 4]]);
    calls[0]?.answer({ kind: "saved", version: 5 });
    await settle();
    expect(status()).toBe("saved");
    expect(autosave.state.get().base).toBe(5);
  });

  it("keeps one save in flight and sends the edits made meanwhile after it", async () => {
    const { autosave, calls, fire, settle, status } = setup();
    autosave.edit(draft("a"));
    fire();
    autosave.edit(draft("b"));
    fire();
    expect(calls).toHaveLength(1);
    calls[0]?.answer({ kind: "saved", version: 5 });
    await settle();
    expect(status()).toBe("unsaved");
    fire();
    expect(calls.map(call => [call.draft.title, call.base])).toEqual([
      ["a", 4],
      ["b", 5],
    ]);
  });

  it("flushes at once and reports whether everything is stored", async () => {
    const { autosave, calls, settle } = setup();
    autosave.edit(draft("a"));
    const flushed = autosave.flush();
    await settle();
    calls[0]?.answer({ kind: "saved", version: 5 });
    expect(await flushed).toBe(true);
    autosave.edit(draft("b"));
    const failing = autosave.flush();
    await settle();
    calls[1]?.answer({ kind: "failed", code: "network" });
    expect(await failing).toBe(false);
  });

  it("retries a failed save later", async () => {
    const { autosave, calls, fire, settle, status } = setup();
    autosave.edit(draft("a"));
    fire();
    calls[0]?.answer({ kind: "failed", code: "server_error" });
    await settle();
    expect(status()).toBe("failed");
    fire();
    expect(calls).toHaveLength(2);
    expect(status()).toBe("saving");
  });

  it("stops on a conflict until the user replaces or reloads", async () => {
    const { autosave, calls, fire, settle, status } = setup();
    autosave.edit(draft("a"));
    fire();
    calls[0]?.answer({ kind: "conflict", stored: 9 });
    await settle();
    expect(status()).toBe("conflict");
    autosave.edit(draft("b"));
    fire();
    expect(calls).toHaveLength(1);
    autosave.replace();
    expect(calls.map(call => [call.draft.title, call.base])).toEqual([
      ["a", 4],
      ["b", 9],
    ]);
    calls[1]?.answer({ kind: "conflict", stored: 10 });
    await settle();
    autosave.reloaded(draft("server"), 10);
    expect(status()).toBe("saved");
    expect(autosave.state.get().base).toBe(10);
  });

  it("ignores a replace when the server named no version", () => {
    const state = autosaveReducer(
      autosaveReducer(autosaveReducer(initialAutosave(1), { type: "edited" }), { type: "sent" }),
      { type: "conflicted", stored: null }
    );
    expect(autosaveReducer(state, { type: "replace" })).toBe(state);
  });
});

describe("save outcome", () => {
  it("reads a 409 with the stored version, other errors as codes", async () => {
    const conflict = new ApiError(409, "/api/movies/1/", "x", { errors: [{ code: "movie_moved_on", version: 7 }] });
    expect(outcomeOfError(conflict)).toEqual({ kind: "conflict", stored: 7 });
    expect(outcomeOfError(new ApiError(500, "/api/movies/1/", "x", null))).toEqual({
      kind: "failed",
      code: "http_500",
    });
    expect(outcomeOfError(new TypeError("offline"))).toEqual({ kind: "failed", code: "network" });
    expect(await saveWith(async () => ({ version: 3 }))).toEqual({ kind: "saved", version: 3 });
  });
});
