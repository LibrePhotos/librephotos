import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createStore } from "../playback/store";
import { initialAutosave } from "./autosaveState";
import type { MovieAutosave } from "./movieAutosave";
import { useMovieLeaveGuard, type MovieLeaveGuard } from "./useMovieLeaveGuard";

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

function autosaveThatSaves(saved: boolean): MovieAutosave {
  return {
    edit: () => undefined,
    flush: vi.fn(async () => saved),
    draft: () => null,
    replace: () => undefined,
    reloaded: () => undefined,
    state: createStore(initialAutosave(1)),
    dispose: () => undefined,
  };
}

async function editorRouter(autosave: MovieAutosave) {
  const seen: { guard: MovieLeaveGuard | null } = { guard: null };
  function Editor() {
    seen.guard = useMovieLeaveGuard(autosave);
    return null;
  }
  const rootRoute = createRootRoute({ component: Outlet });
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "/movies", component: () => null }),
    createRoute({ getParentRoute: () => rootRoute, path: "/edit", component: Editor }),
  ]);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/edit"] }) });
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<RouterProvider router={router} />));
  const guard = () => {
    if (seen.guard === null) throw new Error("not rendered");
    return seen.guard;
  };
  return { router, root, guard };
}

describe("useMovieLeaveGuard", () => {
  it("saves on the way out and leaves when that worked", async () => {
    const autosave = autosaveThatSaves(true);
    const { router, root } = await editorRouter(autosave);
    await act(async () => void router.navigate({ to: "/movies" }));
    await act(async () => new Promise(resolve => setTimeout(resolve, 20)));
    expect(autosave.flush).toHaveBeenCalled();
    expect(router.state.location.pathname).toBe("/movies");
    await act(async () => root.unmount());
  });

  it("asks when the save fails, and stays or leaves without saving", async () => {
    const { router, root, guard } = await editorRouter(autosaveThatSaves(false));
    await act(async () => void router.navigate({ to: "/movies" }));
    await act(async () => new Promise(resolve => setTimeout(resolve, 20)));
    expect(guard().asking).toBe(true);
    expect(router.state.location.pathname).toBe("/edit");
    await act(async () => guard().stay());
    expect(guard().asking).toBe(false);
    expect(router.state.location.pathname).toBe("/edit");
    await act(async () => void router.navigate({ to: "/movies" }));
    await act(async () => new Promise(resolve => setTimeout(resolve, 20)));
    await act(async () => guard().leave());
    await act(async () => new Promise(resolve => setTimeout(resolve, 20)));
    expect(router.state.location.pathname).toBe("/movies");
    await act(async () => root.unmount());
  });
});
