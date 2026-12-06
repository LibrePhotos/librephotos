/**
 * The player's load, probe and fallback as one state per video: a new video starts loading in the
 * very render that shows it, so nothing of the last video's failure reaches it, and a probe that
 * answers for a video no longer shown changes nothing.
 */
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { VideoPlayer } from "./VideoPlayer";

const diagnosticsEnabled = vi.fn<(mediaHash: string | undefined, enabled: boolean) => void>();

vi.mock("../../api_client/auth/hooks", () => ({
  useAccessToken: () => ({ data: { access: { user_id: "1", name: "admin", is_admin: true } } }),
}));
vi.mock("../../util/util", () => ({
  copyToClipboard: () => {},
  copyText: () => Promise.resolve(true),
}));
vi.mock("../../api_client/media", () => ({
  useMediaDiagnosticsQuery: (mediaHash: string | undefined, enabled: boolean) => {
    diagnosticsEnabled(mediaHash, enabled);
    return { data: undefined };
  },
}));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.HTMLMediaElement.prototype.pause = () => {};
});

afterEach(() => {
  vi.unstubAllGlobals();
  diagnosticsEnabled.mockClear();
});

type Answer = { status: number };

/** Every HEAD probe waits until the test answers it. */
function heldProbes() {
  const pending: ((answer: Answer) => void)[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise(resolve => {
          pending.push(({ status }) => resolve({ ok: status < 300, status, headers: { get: () => null } }));
        })
    )
  );
  return {
    answer: async (index: number, status: number) => {
      await act(async () => {
        defined(pending[index])({ status });
        await Promise.resolve();
        await Promise.resolve();
      });
    },
  };
}

type Props = {
  url: string;
  mediaHash: string;
  fallbackUrl?: string;
  onUnplayable?: () => void;
  onPlaying?: () => void;
  playing?: boolean;
};

async function renderPlayer(initial: Props) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = (props: Props) =>
    act(async () => {
      root.render(
        <MantineProvider>
          <VideoPlayer playing={false} {...props} height="80vh" controls />
        </MantineProvider>
      );
    });
  await render(initial);
  return {
    container,
    render,
    fail: () =>
      act(async () => {
        defined(container.querySelector("video")).dispatchEvent(new Event("error"));
      }),
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

const errorPanel = (container: HTMLElement) => container.querySelector(".mantine-Alert-root");

describe("VideoPlayer moving to another video", () => {
  it("never renders the last video's failure against the next one", async () => {
    const probes = heldProbes();
    const player = await renderPlayer({ url: "/media/video/a", mediaHash: "a" });
    await player.fail();
    await probes.answer(0, 403);
    expect(diagnosticsEnabled).toHaveBeenLastCalledWith("a", true);

    await player.render({ url: "/media/video/b", mediaHash: "b" });

    expect(diagnosticsEnabled).not.toHaveBeenCalledWith("b", true);
    expect(errorPanel(player.container)).toBeNull();
    expect(defined(player.container.querySelector("video")).getAttribute("src")).toBe("/media/video/b");
    await player.unmount();
  });

  it("ignores a probe that answers for the video shown before", async () => {
    const probes = heldProbes();
    const player = await renderPlayer({ url: "/media/video/a", mediaHash: "a" });
    await player.fail();

    await player.render({ url: "/media/video/b", mediaHash: "b" });
    await probes.answer(0, 404);

    expect(errorPanel(player.container)).toBeNull();
    await player.unmount();
  });
});

describe("VideoPlayer starting by itself", () => {
  async function start(refusal: DOMException) {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(refusal);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
    const events = { onUnplayable: vi.fn<() => void>(), onPlaying: vi.fn<() => void>() };
    const player = await renderPlayer({ url: "/media/video/a", mediaHash: "a", playing: true, ...events });
    const video = defined(player.container.querySelector("video"));
    await act(async () => video.dispatchEvent(new Event("canplay")));
    return { ...events, play, player, video };
  }

  it("says when the browser does not let it, once, and when the user starts it", async () => {
    const { play, player, video, onUnplayable, onPlaying } = await start(new DOMException("", "NotAllowedError"));
    expect(onUnplayable).toHaveBeenCalledOnce();
    await player.render({ url: "/media/video/a", mediaHash: "a", playing: true, onUnplayable, onPlaying });
    expect(play).toHaveBeenCalledOnce();
    expect(errorPanel(player.container)).toBeNull();

    await act(async () => video.dispatchEvent(new Event("playing")));
    expect(onPlaying).toHaveBeenCalledOnce();
    await player.unmount();
  });

  it("says nothing when a pause or the next video interrupted the start", async () => {
    const { player, onUnplayable } = await start(new DOMException("", "AbortError"));
    expect(onUnplayable).not.toHaveBeenCalled();
    await player.unmount();
  });
});

describe("VideoPlayer reporting a video that cannot play", () => {
  it("says so once, after the probe, and not while it falls back to the conversion", async () => {
    const probes = heldProbes();
    const onUnplayable = vi.fn<() => void>();
    const player = await renderPlayer({
      url: "/media/video/a",
      mediaHash: "a",
      fallbackUrl: "/media/video/a?transcode=1",
      onUnplayable,
    });

    await player.fail();
    await probes.answer(0, 200);
    expect(onUnplayable).not.toHaveBeenCalled();
    expect(defined(player.container.querySelector("video")).getAttribute("src")).toBe("/media/video/a?transcode=1");

    await player.fail();
    expect(onUnplayable).not.toHaveBeenCalled();
    await probes.answer(1, 200);

    expect(errorPanel(player.container)).not.toBeNull();
    expect(onUnplayable).toHaveBeenCalledOnce();
    await player.unmount();
  });
});
