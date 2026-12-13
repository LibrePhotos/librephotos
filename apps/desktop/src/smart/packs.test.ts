import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PackStatus } from "../ipc";

const fake = vi.hoisted(() => ({
  id: "",
  status: null as PackStatus | null,
  listener: null as ((s: PackStatus) => void) | null,
  settings: {} as Record<string, boolean>,
  calls: [] as string[],
  removeFails: false,
  releasing: null as Promise<void> | null,
}));

const pack = (state: PackStatus["state"], error: string | null = null): PackStatus => ({
  id: fake.id,
  state,
  done: 0,
  total: 10,
  error,
  needsRestart: false,
});

const release = async () => {
  fake.calls.push("release");
  await fake.releasing;
};
const clear = async () => {
  fake.calls.push("clear");
};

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
  smartRelease: release,
  textRelease: release,
  onPackStatus: async (h: (s: PackStatus) => void) => {
    fake.listener = h;
    return () => undefined;
  },
}));
vi.mock("../edits/settings", () => ({
  loadSettings: async () => fake.settings,
  saveSettings: async (patch: Record<string, boolean>) => {
    fake.settings = { ...fake.settings, ...patch };
  },
}));
vi.mock("../db/database", () => ({ db: {} }));
vi.mock("@librephotos/local-db", () => ({
  clearEmbeddings: clear,
  clearTexts: clear,
}));

const { pictureTextSwitch, smartSearchSwitch } = await import("./packs");

describe.each([
  { pack: "smart search", packSwitch: smartSearchSwitch, on: "smartSearch", paused: "smartPaused", deleting: "smartDeleting" },
  { pack: "text in pictures", packSwitch: pictureTextSwitch, on: "textInPictures", paused: "textInPicturesPaused", deleting: "textInPicturesDeleting" },
])("the $pack pack", ({ packSwitch, on, paused, deleting }) => {
  const { feature, start, turnOn, turnOff, retry, cancel } = packSwitch;

  beforeEach(() => {
    fake.id = feature.id;
    fake.status = pack("absent");
    fake.settings = { [on]: false, [paused]: false, [deleting]: false };
    fake.calls = [];
    fake.removeFails = false;
    fake.releasing = null;
    feature.setEnabled(false);
  });

  it("keeps a failure the download reported before the install answered", async () => {
    await start();
    await turnOn();
    expect(fake.settings[on]).toBe(true);
    expect(feature.state()).toMatchObject({ enabled: true, pack: { state: "failed", error: "the download stopped unexpectedly" } });
  });

  it("deletes the files and what was found only when asked", async () => {
    await turnOff(false);
    expect(fake.calls).toEqual(["release"]);
    await turnOff(true);
    expect(fake.calls).toEqual(["release", "release", "remove", "clear"]);
    expect(feature.state()).toMatchObject({ enabled: false, pack: { state: "absent" } });
    expect(fake.settings[deleting]).toBe(false);
  });

  it("turns on only after a deletion that still waits for the batch is done", async () => {
    let release = () => {};
    fake.releasing = new Promise(resolve => {
      release = resolve;
    });
    const off = turnOff(true);
    await vi.waitFor(() => expect(fake.calls).toEqual(["release"]));
    const turningOn = turnOn();
    await new Promise(r => setTimeout(r, 20));
    expect(fake.calls).toEqual(["release"]);
    expect(fake.settings).toMatchObject({ [on]: false, [deleting]: true });
    release();
    await Promise.all([off, turningOn]);
    expect(fake.calls).toEqual(["release", "remove", "clear", "install"]);
    expect(fake.settings).toMatchObject({ [on]: true, [deleting]: false });
    expect(feature.state().enabled).toBe(true);
  });

  it("forgets an old error of the model when it is turned on", async () => {
    feature.setFailed("not ready yet");
    await turnOn();
    expect(feature.state().failed).toBeNull();
  });

  it("ends off when it is turned off while it is still turning on", async () => {
    const turningOn = turnOn();
    const off = turnOff(false);
    await Promise.all([turningOn, off]);
    expect(feature.state().enabled).toBe(false);
    expect(fake.settings[on]).toBe(false);
  });

  it("stays cancelled over a restart until it is resumed", async () => {
    fake.settings[on] = true;
    await cancel();
    await start();
    expect(feature.state().enabled).toBe(true);
    expect(fake.calls).toEqual([]);
    await retry();
    expect(fake.calls).toEqual(["install"]);
    fake.status = pack("absent");
    await start();
    expect(fake.calls).toEqual(["install", "install"]);
  });

  it("finishes a deletion that failed or was cut off at the next start", async () => {
    fake.settings[on] = true;
    fake.removeFails = true;
    await expect(turnOff(true)).rejects.toThrow("did not stop in time");
    expect(fake.settings).toMatchObject({ [on]: false, [deleting]: true });
    expect(fake.calls).toEqual(["release"]);
    feature.setPack(null);
    await expect(start()).rejects.toThrow("did not stop in time");
    expect(feature.state()).toMatchObject({ enabled: false, pack: { state: "absent" } });
    fake.removeFails = false;
    await start();
    expect(fake.calls).toEqual(["release", "remove", "clear"]);
    expect(fake.settings[deleting]).toBe(false);
    expect(feature.state().enabled).toBe(false);
  });
});
