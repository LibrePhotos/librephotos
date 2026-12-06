import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useOriginalImage, type OriginalImage } from "./useOriginalImage";

class FakeImage {
  static made: FakeImage[] = [];
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src = "";
  naturalWidth = 0;
  naturalHeight = 0;
  constructor() {
    FakeImage.made.push(this);
  }
  removeAttribute() {
    this.src = "";
  }
}

let root: Root;
let shown: OriginalImage | undefined;

function Host({ url }: Readonly<{ url: string }>) {
  shown = useOriginalImage(url, true);
  return null;
}

const show = (url: string) => act(async () => root.render(<Host url={url} />));

const answers = (status: number, mediaError: string | null) =>
  vi.stubGlobal("fetch", () =>
    Promise.resolve({ status, headers: { get: (name: string) => (name === "X-Media-Error" ? mediaError : null) } })
  );

const failLatest = () => act(async () => FakeImage.made.at(-1)?.onerror?.());

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  FakeImage.made = [];
  shown = undefined;
  vi.stubGlobal("Image", FakeImage);
  root = createRoot(document.createElement("div"));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

describe("useOriginalImage", () => {
  it.each([
    ["drive_not_connected", "driveaway"],
    ["another_drive", "anotherdrive"],
  ])("says what the server says about the drive (%s)", async (code, status) => {
    answers(404, code);
    await show("/media/photos/a");
    await failLatest();
    expect(shown?.status).toBe(status);
  });

  it("only says it failed for any other answer, or none", async () => {
    answers(404, null);
    await show("/media/photos/a");
    await failLatest();
    expect(shown?.status).toBe("failed");

    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    await show("/media/photos/b");
    await failLatest();
    expect(shown?.status).toBe("failed");
  });

  it("loads again on retry", async () => {
    answers(404, "drive_not_connected");
    await show("/media/photos/a");
    await failLatest();
    await act(async () => shown?.retry());
    expect(shown?.status).toBe("loading");
    expect(FakeImage.made).toHaveLength(2);
  });

  it("drops the answer about a picture that is no longer shown", async () => {
    let answer: (response: unknown) => void = () => {};
    vi.stubGlobal("fetch", () => new Promise(resolve => (answer = resolve)));
    await show("/media/photos/a");
    await failLatest();
    await show("/media/photos/b");
    await act(async () => answer({ status: 404, headers: { get: () => "drive_not_connected" } }));
    expect(shown?.status).toBe("loading");
  });
});
