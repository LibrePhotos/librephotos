import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileEntry } from "../ipc";
import type { RemoteOf } from "../library/api";

type Asked = { path: string; answer(remote: RemoteOf): void };

const fake = vi.hoisted(() => ({
  asked: [] as Asked[],
  changed: null as (() => void) | null,
}));

vi.mock("../db/database", () => ({
  hub: {
    watch: (_tables: string[], wake: () => void) => {
      fake.changed = wake;
      return () => (fake.changed = null);
    },
  },
}));

vi.mock("../library/hooks", () => ({
  useServerStatus: () => [{ connected: true, url: "http://server", userId: 1 }, () => undefined],
}));

vi.mock("../library/api", () => ({
  serverRemoteOf: (path: string) => new Promise<RemoteOf>(answer => fake.asked.push({ path, answer })),
}));

vi.mock("../library/serverApi", () => ({
  fetchServerPhotoDetails: () => Promise.resolve(null),
  fetchPhotoAlbums: () => Promise.resolve(null),
}));

const { useServerDetails } = await import("./serverDetails");

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const absent = (path: string): RemoteOf => ({ state: "absent", photoId: null, md5: path, imageHash: null, inLibrary: true });
const fileAt = (path: string): FileEntry => ({ path, name: path, size: 1, modifiedMs: 1, kind: "image" });

let root: Root;
let seen = "";

function Panel({ file }: { file: FileEntry }) {
  const [details] = useServerDetails(file);
  seen = details.status === "ready" ? `ready ${details.remote.md5 ?? ""}` : details.status;
  return null;
}

const show = (path: string) => act(() => root.render(createElement(Panel, { file: fileAt(path) })));
const answer = (index: number) =>
  act(async () => {
    const asked = fake.asked[index];
    asked?.answer(absent(asked.path));
    await Promise.resolve();
  });

beforeEach(() => {
  vi.useFakeTimers();
  fake.asked = [];
  root = createRoot(document.createElement("div"));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe("the server row of the info panel", () => {
  it("shows the answer it was waiting for when the upload queue changes meanwhile", async () => {
    show("a.jpg");
    expect(seen).toBe("loading");
    act(() => {
      fake.changed?.();
      vi.advanceTimersByTime(2500);
    });
    expect(fake.asked).toHaveLength(2);
    await answer(0);
    expect(seen).toBe("ready a.jpg");
    await answer(1);
    expect(seen).toBe("ready a.jpg");
  });

  it("never shows an answer about a picture that was left", async () => {
    show("a.jpg");
    show("b.jpg");
    await answer(0);
    expect(seen).toBe("loading");
    await answer(1);
    expect(seen).toBe("ready b.jpg");
  });

  it("keeps a newer answer when an older one arrives late", async () => {
    show("a.jpg");
    act(() => {
      fake.changed?.();
      vi.advanceTimersByTime(2500);
    });
    await act(async () => {
      fake.asked[1]?.answer({ ...absent("a.jpg"), md5: "newer" });
      await Promise.resolve();
    });
    expect(seen).toBe("ready newer");
    await answer(0);
    expect(seen).toBe("ready newer");
  });
});
