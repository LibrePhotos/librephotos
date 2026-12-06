/** The lightbox's slideshow: its timer, what it waits for, and what holds it. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { PHOTO_MAX_WAIT_MS, useSlideshow } from "./useSlideshow";

const settings = vi.hoisted(() => ({ interval: undefined as number | undefined }));

vi.mock("../../api_client/user/hooks", () => ({
  useCurrentUserSelfDetailsQuery: () => ({
    data: settings.interval === undefined ? undefined : { slideshow_interval: settings.interval },
  }),
}));

type Args = Parameters<typeof useSlideshow>[0];
type Slideshow = ReturnType<typeof useSlideshow>;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  settings.interval = undefined;
});

async function renderSlideshow({ seen = true, ...overrides }: Partial<Args> & { seen?: boolean } = {}) {
  const onMoveNextRequest = vi.fn<() => void>();
  const args: Args = {
    startSlideshow: true,
    isPublic: false,
    type: "photo",
    mainSrc: "a",
    nextSrc: "b",
    onMoveNextRequest,
    ...overrides,
  };
  let latest: Slideshow | undefined;
  function Probe(props: Args) {
    latest = useSlideshow(props);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  const rerender = (next: Partial<Args>) => act(async () => root.render(<Probe {...args} {...next} />));
  await rerender({});
  const current = () => defined(latest);
  if (seen) await act(async () => current().mediaEvents.onSettled());
  return { current, rerender, onMoveNextRequest };
}

describe("useSlideshow", () => {
  it("moves on after the user's interval, with the ring filling up", async () => {
    settings.interval = 3;
    const show = await renderSlideshow();
    expect(show.current().slideshowInterval).toBe(3);

    await act(async () => vi.advanceTimersByTime(1500));
    expect(show.current().slideshowProgress).toBe(50);

    await act(async () => vi.advanceTimersByTime(1500));
    expect(show.onMoveNextRequest).toHaveBeenCalledOnce();
  });

  it("takes five seconds without a setting, and an interval picked in the lightbox over it", async () => {
    const show = await renderSlideshow();
    expect(show.current().slideshowInterval).toBe(5);

    await act(async () => show.current().setSlideshowInterval(10));

    expect(show.current().slideshowInterval).toBe(10);
  });

  it("stops after the last photo", async () => {
    const show = await renderSlideshow({ nextSrc: null });

    await act(async () => vi.advanceTimersByTime(5000));

    expect(show.onMoveNextRequest).not.toHaveBeenCalled();
    expect(show.current().isSlideshowActive).toBe(false);
  });

  it("waits for a video to end instead of a timer", async () => {
    const show = await renderSlideshow({ type: "video" });

    await act(async () => vi.advanceTimersByTime(10000));
    expect(show.onMoveNextRequest).not.toHaveBeenCalled();

    await act(async () => show.current().mediaEvents.onEnded());
    expect(show.onMoveNextRequest).toHaveBeenCalledOnce();
  });

  it("stops when the last video ends", async () => {
    const show = await renderSlideshow({ type: "video", nextSrc: null });

    await act(async () => show.current().mediaEvents.onEnded());

    expect(show.current().isSlideshowActive).toBe(false);
  });

  it("does nothing when a video ends outside a slideshow", async () => {
    const show = await renderSlideshow({ type: "video", startSlideshow: false });

    await act(async () => show.current().mediaEvents.onEnded());

    expect(show.onMoveNextRequest).not.toHaveBeenCalled();
  });

  it("toggles, and starts the ring over on the next photo", async () => {
    const show = await renderSlideshow({ startSlideshow: false });

    await act(async () => show.current().toggleSlideshow());
    await act(async () => vi.advanceTimersByTime(2500));
    expect(show.current().slideshowProgress).toBe(50);

    await show.rerender({ mainSrc: "b" });

    expect(show.current().isSlideshowActive).toBe(true);
    expect(show.current().slideshowProgress).toBe(0);
  });

  it("holds while the viewer is in another mode, and goes on from where it was", async () => {
    const show = await renderSlideshow();
    await act(async () => vi.advanceTimersByTime(2500));

    await show.rerender({ held: true });
    await act(async () => vi.advanceTimersByTime(10000));
    expect(show.onMoveNextRequest).not.toHaveBeenCalled();
    expect(show.current().slideshowProgress).toBe(50);

    await show.rerender({ held: false });
    await act(async () => vi.advanceTimersByTime(2500));
    expect(show.onMoveNextRequest).toHaveBeenCalledOnce();
  });

  it("keeps its time when the list behind it hands it a new step function", async () => {
    const show = await renderSlideshow();
    await act(async () => vi.advanceTimersByTime(2500));

    const onMoveNextRequest = vi.fn<() => void>();
    await show.rerender({ onMoveNextRequest, nextSrc: "b2" });
    await act(async () => vi.advanceTimersByTime(2500));

    expect(onMoveNextRequest).toHaveBeenCalledOnce();
  });

  it("gives a video that cannot play a photo's time instead of waiting for its end", async () => {
    const show = await renderSlideshow({ type: "video" });

    await act(async () => show.current().mediaEvents.onUnplayable());
    await act(async () => vi.advanceTimersByTime(5000));

    expect(show.onMoveNextRequest).toHaveBeenCalledOnce();
  });

  it("moves on from a video that ended while it was held once it is let go", async () => {
    const show = await renderSlideshow({ type: "video", held: true });

    await act(async () => show.current().mediaEvents.onEnded());
    expect(show.onMoveNextRequest).not.toHaveBeenCalled();

    await show.rerender({ held: false });
    expect(show.onMoveNextRequest).toHaveBeenCalledOnce();
  });

  it("starts a photo's time once it is on screen, so a slow one is not skipped unseen", async () => {
    const show = await renderSlideshow({ seen: false });
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(show.onMoveNextRequest).not.toHaveBeenCalled();
    expect(show.current().slideshowProgress).toBe(0);

    await act(async () => show.current().mediaEvents.onSettled());
    await act(async () => vi.advanceTimersByTime(4900));
    expect(show.onMoveNextRequest).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(100));
    expect(show.onMoveNextRequest).toHaveBeenCalledOnce();
  });

  it("does not wait for ever for a photo that never loads", async () => {
    const show = await renderSlideshow({ seen: false });
    await act(async () => vi.advanceTimersByTime(PHOTO_MAX_WAIT_MS));
    await act(async () => vi.advanceTimersByTime(5000));
    expect(show.onMoveNextRequest).toHaveBeenCalledOnce();
  });

  it("waits for the next page of the list instead of stopping in the middle", async () => {
    const show = await renderSlideshow({ nextSrc: null, nextLoading: true });
    await act(async () => vi.advanceTimersByTime(20_000));
    expect(show.current().isSlideshowActive).toBe(true);
    expect(show.current().slideshowProgress).toBe(100);

    await show.rerender({ nextSrc: "b", nextLoading: false });
    expect(show.onMoveNextRequest).toHaveBeenCalledOnce();
  });

  it("stops when the page it waited for turns out not to exist", async () => {
    const show = await renderSlideshow({ type: "video", nextSrc: null, nextLoading: true });
    await act(async () => show.current().mediaEvents.onEnded());
    expect(show.current().isSlideshowActive).toBe(true);

    await show.rerender({ type: "video", nextSrc: null, nextLoading: false });
    expect(show.current().isSlideshowActive).toBe(false);
  });

  it("moves on when it is started on a video that has already ended", async () => {
    const show = await renderSlideshow({ type: "video", startSlideshow: false });
    await act(async () => show.current().mediaEvents.onEnded());
    expect(show.onMoveNextRequest).not.toHaveBeenCalled();

    await act(async () => show.current().toggleSlideshow());
    expect(show.onMoveNextRequest).toHaveBeenCalledOnce();
  });

  it("lets a video that plays after all, or again, play to its end", async () => {
    const show = await renderSlideshow({ type: "video" });
    await act(async () => show.current().mediaEvents.onUnplayable());
    await act(async () => vi.advanceTimersByTime(3000));
    await act(async () => show.current().mediaEvents.onPlaying());
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(show.onMoveNextRequest).not.toHaveBeenCalled();

    await show.rerender({ type: "video", held: true });
    await act(async () => show.current().mediaEvents.onEnded());
    await act(async () => show.current().mediaEvents.onPlaying());
    await show.rerender({ type: "video", held: false });
    expect(show.onMoveNextRequest).not.toHaveBeenCalled();
    await act(async () => show.current().mediaEvents.onEnded());
    expect(show.onMoveNextRequest).toHaveBeenCalledOnce();
  });

  it("gives the last photo its time again when it is started there again", async () => {
    const show = await renderSlideshow({ nextSrc: null });
    await act(async () => vi.advanceTimersByTime(5000));
    expect(show.current().isSlideshowActive).toBe(false);

    await act(async () => show.current().toggleSlideshow());
    await act(async () => vi.advanceTimersByTime(4000));
    expect(show.current().isSlideshowActive).toBe(true);
    await act(async () => vi.advanceTimersByTime(1000));
    expect(show.current().isSlideshowActive).toBe(false);
  });
});
