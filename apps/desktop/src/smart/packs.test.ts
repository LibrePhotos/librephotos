import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PackStatus } from "../ipc";

const fake = vi.hoisted(() => ({
  status: null as PackStatus | null,
  listener: null as ((s: PackStatus) => void) | null,
  settings: { smartSearch: false, smartPaused: false, smartDeleting: false },
  calls: [] as string[],
  removeFails: false,
}));

const pack = (state: PackStatus["state"], error: string | null = null): PackStatus => ({
  id: "smart-search",
  state,
  done: 0,
  total: 10,
  error,
});

vi.mock("../ipc", () => ({
  inTauri: true,
  mlPackStatus: async () => fake.status,
  mlPackInstall: async () => {
    fake.calls.push("install");
    const reply = pack("downloading");
    fake.status = pack("failed", "the download stopped unexpectedly");
    fake.listener?.(fake.status);
    return reply;
  },
  mlPackCancel: async () => true,
  mlPackRemove: async () => {
    if (fake.removeFails) throw new Error("the download did not stop in time");
    fake.calls.push("remove");
    fake.status = pack("absent");
    return null;
  },
  smartRelease: async () => {
    fake.calls.push("release");
  },
  onPackStatus: async (h: (s: PackStatus) => void) => {
    fake.listener = h;
    return () => undefined;
  },
}));
vi.mock("../edits/settings", () => ({
  loadSettings: async () => fake.settings,
  saveSettings: async (patch: Partial<typeof fake.settings>) => {
    fake.settings = { ...fake.settings, ...patch };
  },
}));
vi.mock("../db/database", () => ({ db: {} }));
vi.mock("@librephotos/local-db", () => ({
  clearEmbeddings: async () => {
    fake.calls.push("clear");
  },
}));

const { cancelSmartDownload, retrySmartSearch, startSmartSearch, turnSmartSearchOff, turnSmartSearchOn } = await import("./packs");
const { setSmartEnabled, smartState } = await import("./state");

describe("smart search pack", () => {
  beforeEach(() => {
    fake.status = pack("absent");
    fake.settings = { smartSearch: false, smartPaused: false, smartDeleting: false };
    fake.calls = [];
    fake.removeFails = false;
    setSmartEnabled(false);
  });

  it("keeps a failure the download reported before the install answered", async () => {
    await startSmartSearch();
    await turnSmartSearchOn();
    expect(fake.settings.smartSearch).toBe(true);
    expect(smartState()).toMatchObject({ enabled: true, pack: { state: "failed", error: "the download stopped unexpectedly" } });
  });

  it("deletes the files and what was found only when asked", async () => {
    await turnSmartSearchOff(false);
    expect(fake.calls).toEqual(["release"]);
    await turnSmartSearchOff(true);
    expect(fake.calls).toEqual(["release", "release", "remove", "clear"]);
    expect(smartState()).toMatchObject({ enabled: false, pack: { state: "absent" } });
    expect(fake.settings.smartDeleting).toBe(false);
  });

  it("stays cancelled over a restart until it is resumed", async () => {
    fake.settings.smartSearch = true;
    await cancelSmartDownload();
    await startSmartSearch();
    expect(smartState().enabled).toBe(true);
    expect(fake.calls).toEqual([]);
    await retrySmartSearch();
    expect(fake.calls).toEqual(["install"]);
    fake.status = pack("absent");
    await startSmartSearch();
    expect(fake.calls).toEqual(["install", "install"]);
  });

  it("finishes a deletion that failed or was cut off at the next start", async () => {
    fake.settings.smartSearch = true;
    fake.removeFails = true;
    await expect(turnSmartSearchOff(true)).rejects.toThrow("did not stop in time");
    expect(fake.settings).toMatchObject({ smartSearch: false, smartDeleting: true });
    expect(fake.calls).toEqual(["release"]);
    fake.removeFails = false;
    await startSmartSearch();
    expect(fake.calls).toEqual(["release", "remove", "clear"]);
    expect(fake.settings.smartDeleting).toBe(false);
    expect(smartState().enabled).toBe(false);
  });
});
