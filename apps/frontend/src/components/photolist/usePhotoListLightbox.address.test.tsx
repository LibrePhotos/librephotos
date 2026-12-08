import { PigPhoto } from "@librephotos/api-client";
import { RouterProvider } from "@tanstack/react-router";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { createTestRouter, searchOf, settle, type TestRouter } from "../../util/memoryRouter.test-utils";
import type { PigHandle } from "./PhotoListView";
import { STEP_ADDRESS_DELAY_MS, usePhotoListLightbox, type PhotoListLightbox } from "./usePhotoListLightbox";

vi.mock("../../api_client/photos/hooks", () => ({
  useFetchPhotoDetailsQuery: () => ({ data: undefined, isError: false }),
}));

const KEY_REPEAT_MS = 30;
const HELD_KEY_STEPS = 40;

const photo = (n: number) =>
  PigPhoto.parse({ id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, image_hash: `h${n}`, aspectRatio: 1 });
const list = Array.from({ length: HELD_KEY_STEPS + 2 }, (_, n) => photo(n));
const idOf = (n: number) => defined(list[n]).id;
const pig = { current: null as PigHandle<PigPhoto> | null };
const grid = { current: null as HTMLDivElement | null };

const latest: { lightbox?: PhotoListLightbox } = {};
function Grid() {
  latest.lightbox = usePhotoListLightbox(list, pig, grid, { ready: true, isPublic: false });
  return null;
}
const lightbox = () => defined(latest.lightbox, "the lightbox hook");

const mounted: Array<() => void> = [];

async function renderAt(url: string): Promise<TestRouter> {
  const router = createTestRouter(
    [
      {
        path: "/",
        component: Grid,
        validateSearch: search => ({ photo: typeof search.photo === "string" ? search.photo : undefined }),
      },
    ],
    url
  );
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<RouterProvider router={router} />));
  await settle(router);
  mounted.push(() => act(() => root.unmount()));
  return router;
}

async function wait(router: TestRouter, ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await settle(router);
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});

afterEach(() => {
  mounted.splice(0).forEach(unmount => unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("usePhotoListLightbox address while stepping", () => {
  it("writes the address once when a held arrow key steps through many photos", async () => {
    const router = await renderAt(`/?photo=${idOf(0)}`);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const replace = vi.spyOn(router.history, "replace");

    for (let n = 1; n <= HELD_KEY_STEPS; n += 1) {
      act(() => lightbox().handleLightboxImageChange(idOf(n)));
      await wait(router, KEY_REPEAT_MS);
    }
    expect(replace).not.toHaveBeenCalled();
    expect(searchOf(router).get("photo")).toBe(idOf(0));

    await wait(router, STEP_ADDRESS_DELAY_MS);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(searchOf(router).get("photo")).toBe(idOf(HELD_KEY_STEPS));
    expect(lightbox().lightboxImageId).toBe(idOf(HELD_KEY_STEPS));
  });

  it("writes each step whose address had time to settle", async () => {
    const router = await renderAt(`/?photo=${idOf(0)}`);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    act(() => lightbox().handleLightboxImageChange(idOf(1)));
    await wait(router, STEP_ADDRESS_DELAY_MS);
    expect(searchOf(router).get("photo")).toBe(idOf(1));

    act(() => lightbox().handleLightboxImageChange(idOf(2)));
    await wait(router, STEP_ADDRESS_DELAY_MS);
    expect(searchOf(router).get("photo")).toBe(idOf(2));
  });

  it("stays closed when the close comes before the step's address", async () => {
    const router = await renderAt(`/?photo=${idOf(0)}`);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    act(() => lightbox().handleLightboxImageChange(idOf(1)));
    act(() => lightbox().closeLightbox());
    await wait(router, STEP_ADDRESS_DELAY_MS * 2);

    expect(searchOf(router).get("photo")).toBeNull();
    expect(lightbox().lightboxOpen).toBe(false);
  });

  it("stays closed when Back comes before the step's address", async () => {
    const router = await renderAt("/");
    act(() => lightbox().showLightbox(idOf(0), true));
    await settle(router);
    expect(searchOf(router).get("photo")).toBe(idOf(0));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    act(() => lightbox().handleLightboxImageChange(idOf(1)));
    act(() => router.history.back());
    await wait(router, STEP_ADDRESS_DELAY_MS * 2);

    expect(searchOf(router).get("photo")).toBeNull();
    expect(lightbox().lightboxOpen).toBe(false);
  });
});
