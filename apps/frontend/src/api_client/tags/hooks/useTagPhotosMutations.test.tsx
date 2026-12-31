import type { TagList } from "@librephotos/api-client";
import { tagKeys } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "../../../util/defined.test-utils";
import { useFetchPhotoTagsQuery } from "./useFetchTagsQuery";
import { usePhotoTagChangeMutation, useRemoveFromTagMutation } from "./useTagPhotosMutations";

const notified = vi.hoisted(() => ({
  removePhotosFromTag: vi.fn<(name: string, count: number, inside: boolean, undo?: () => Promise<unknown>) => void>(),
  undoIncomplete: vi.fn<(names: readonly string[]) => void>(),
  tagChangeFailed: vi.fn<(kind: "add" | "remove", name: string) => void>(),
}));

vi.mock("../../../service/notifications", () => ({
  notification: { ...notified, saveFailed: () => {} },
}));
vi.mock("../../urls", () => ({ serverAddress: "" }));

type Sent = { url: string; method: string; body: unknown };

const parsed = (text: string): unknown => JSON.parse(text);
type Answer = { status: number; body: unknown };

let root: ReturnType<typeof createRoot>;
let sent: Sent[];
let queryClient: QueryClient;

const json = ({ status, body }: Answer) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function serve(answer: (request: Sent) => Answer | Promise<Answer>) {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = {
      url: String(input),
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? parsed(init.body) : undefined,
    };
    sent.push(request);
    return json(await answer(request));
  });
}

const tag = (id: number, name: string) => ({ id, name, photo_count: 1, parent: null });
const row = (id: number, name: string) => ({ ...tag(id, name), cover_photos: [], child_count: 0 });

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  notified.removePhotosFromTag.mockReset();
  notified.undoIncomplete.mockReset();
  notified.tagChangeFailed.mockReset();
  queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  sent = [];
  root = createRoot(document.createElement("div"));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

async function mount<T>(useHook: () => T): Promise<() => T> {
  let value: T | undefined;
  function Probe() {
    value = useHook();
    return null;
  }
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>
    )
  );
  return () => defined(value);
}

const photoTags = (photoId: string) => queryClient.getQueryData<TagList>(tagKeys.photo(photoId));

describe("usePhotoTagChangeMutation", () => {
  it("counts a removal as done when the tag was deleted elsewhere", async () => {
    serve(() => ({ status: 404, body: {} }));
    queryClient.setQueryData(tagKeys.photo("p1"), [row(7, "beach")]);
    const change = await mount(usePhotoTagChangeMutation);
    await act(async () => {
      await change().mutateAsync({ photoId: "p1", kind: "remove", tag: tag(7, "beach") });
    });
    expect(photoTags("p1")).toEqual([]);
  });

  it("creates an unknown tag, adds it, and writes only to the photo it was typed on", async () => {
    serve(request =>
      request.url.endsWith("/tags/") ? { status: 201, body: tag(9, "sunset") } : { status: 200, body: tag(9, "sunset") }
    );
    queryClient.setQueryData(tagKeys.photo("p1"), [row(7, "beach")]);
    queryClient.setQueryData(tagKeys.photo("p2"), [row(7, "beach")]);
    const change = await mount(usePhotoTagChangeMutation);
    await act(async () => {
      await change().mutateAsync({ photoId: "p1", kind: "add", name: "sunset" });
    });
    expect(sent.map(({ url, method }) => `${method} ${url}`)).toEqual(["POST /api/tags/", "POST /api/tags/9/add/"]);
    expect(photoTags("p1")?.map(known => known.name)).toEqual(["beach", "sunset"]);
    expect(photoTags("p2")?.map(known => known.name)).toEqual(["beach"]);
  });

  it("keeps both of two changes in flight at once", async () => {
    const answers: Array<() => void> = [];
    serve(
      () =>
        new Promise<Answer>(resolve => {
          answers.push(() => resolve({ status: 200, body: tag(1, "x") }));
        })
    );
    queryClient.setQueryData(tagKeys.photo("p1"), [row(7, "beach")]);
    const change = await mount(usePhotoTagChangeMutation);
    let both: Promise<unknown> = Promise.resolve();
    await act(async () => {
      both = Promise.all([
        change().mutateAsync({ photoId: "p1", kind: "add", name: "sunset", tag: tag(9, "sunset") }),
        change().mutateAsync({ photoId: "p1", kind: "remove", tag: tag(7, "beach") }),
      ]);
    });
    await act(async () => {
      answers.reverse().forEach(answer => answer());
      await both;
    });
    expect(photoTags("p1")?.map(known => known.name)).toEqual(["sunset"]);
  });

  it("fetches the photo's tags again when a change answers during their first load", async () => {
    let first = true;
    serve(request => {
      if (request.method === "GET" && first) {
        first = false;
        return new Promise<Answer>(() => {});
      }
      if (request.method === "GET") return { status: 200, body: { results: [row(9, "sunset")], next: null } };
      return { status: 200, body: tag(9, "sunset") };
    });
    const hooks = await mount(() => ({ tags: useFetchPhotoTagsQuery("p1"), change: usePhotoTagChangeMutation() }));
    await act(async () => {
      await hooks().change.mutateAsync({ photoId: "p1", kind: "add", name: "sunset", tag: tag(9, "sunset") });
    });
    await act(async () => {
      await queryClient.getQueryCache().find({ queryKey: tagKeys.photo("p1") })?.promise;
    });
    expect(hooks().tags.data?.map(known => known.name)).toEqual(["sunset"]);
    expect(sent.filter(({ method }) => method === "GET")).toHaveLength(2);
  });

  it("adds a created tag to the cached list and marks the list stale without fetching it", async () => {
    serve(request =>
      request.url.endsWith("/tags/") ? { status: 201, body: tag(9, "sunset") } : { status: 200, body: tag(9, "sunset") }
    );
    queryClient.setQueryData(tagKeys.list(), [row(7, "beach")]);
    queryClient.setQueryData(tagKeys.photo("p1"), []);
    const change = await mount(usePhotoTagChangeMutation);
    await act(async () => {
      await change().mutateAsync({ photoId: "p1", kind: "add", name: "sunset" });
    });
    expect(queryClient.getQueryData<TagList>(tagKeys.list())?.map(known => known.name)).toEqual(["beach", "sunset"]);
    expect(queryClient.getQueryState(tagKeys.list())?.isInvalidated).toBe(true);
    expect(sent.filter(({ method }) => method === "GET")).toEqual([]);
  });

  it("names the tag when a change fails", async () => {
    serve(() => ({ status: 400, body: {} }));
    const change = await mount(usePhotoTagChangeMutation);
    await act(async () => {
      await change()
        .mutateAsync({ photoId: "p1", kind: "add", name: "sunset", tag: tag(9, "sunset") })
        .catch(() => undefined);
    });
    expect(notified.tagChangeFailed).toHaveBeenCalledWith("add", "sunset");
  });
});

const removalAnswer = (removed: Array<{ tag: number; photos: string[] }>, extra: object = {}) => ({
  status: 200,
  body: { ...tag(7, "Italy"), removed, ...extra },
});

const undoOf = () => defined(defined(notified.removePhotosFromTag.mock.calls[0])[3], "an Undo");

describe("useRemoveFromTagMutation", () => {
  it("takes picked photos off the tag and the tags inside it, and Undo puts them back", async () => {
    serve(request =>
      request.url.endsWith("/remove/")
        ? removalAnswer([
            { tag: 7, photos: ["p1"] },
            { tag: 8, photos: ["p2"] },
            { tag: 9, photos: [] },
          ])
        : { status: 200, body: tag(7, "Italy") }
    );
    const remove = await mount(useRemoveFromTagMutation);
    await act(async () => {
      await remove().mutateAsync({ id: 7, name: "Italy", photos: ["p1", "p2"], count: 2, hasInside: true });
    });
    expect(defined(sent[0]).body).toEqual({ photos: ["p1", "p2"], include_descendants: true });
    await act(async () => {
      await undoOf()();
    });
    expect(sent.slice(1).map(({ url, body }) => ({ url, body }))).toEqual([
      { url: "/api/tags/7/add/", body: { photos: ["p1"] } },
      { url: "/api/tags/8/add/", body: { photos: ["p2"] } },
    ]);
  });

  it("says what the server removed, and names the tags inside only when one of them lost photos", async () => {
    serve(() => removalAnswer([{ tag: 7, photos: ["p1"] }], { removed_count: 1 }));
    const remove = await mount(useRemoveFromTagMutation);
    await act(async () => {
      await remove().mutateAsync({ id: 7, name: "Italy", photos: ["p1", "p2"], count: 2, hasInside: true });
    });
    expect(notified.removePhotosFromTag).toHaveBeenCalledWith("Italy", 1, false, expect.any(Function));

    serve(() =>
      removalAnswer(
        [
          { tag: 7, photos: ["p1"] },
          { tag: 8, photos: ["p2"] },
        ],
        { removed_count: 2 }
      )
    );
    await act(async () => {
      await remove().mutateAsync({ id: 7, name: "Italy", photos: ["p1", "p2"], count: 2, hasInside: true });
    });
    expect(notified.removePhotosFromTag).toHaveBeenLastCalledWith("Italy", 2, true, expect.any(Function));
  });

  it("counts the selection when an older server sends no removed_count", async () => {
    serve(() => removalAnswer([{ tag: 7, photos: ["p1", "p2"] }]));
    const remove = await mount(useRemoveFromTagMutation);
    await act(async () => {
      await remove().mutateAsync({ id: 7, name: "Italy", photos: ["p1", "p2"], count: 2, hasInside: false });
    });
    expect(notified.removePhotosFromTag).toHaveBeenCalledWith("Italy", 2, false, expect.any(Function));
  });

  it("sends Select all as the list's query, offers no Undo and says the tags inside lost them too", async () => {
    serve(() => removalAnswer([], { removed_count: 33 }));
    const remove = await mount(useRemoveFromTagMutation);
    await act(async () => {
      await remove().mutateAsync({
        id: 7,
        name: "Italy",
        photos: [],
        selectAll: { query: { tag: 7 }, excludedHashes: ["h"] },
        count: 40,
        hasInside: true,
      });
    });
    expect(defined(sent[0]).body).toEqual({
      select_all: true,
      query: { tag: 7 },
      excluded_hashes: ["h"],
      include_descendants: true,
    });
    expect(notified.removePhotosFromTag).toHaveBeenCalledWith("Italy", 33, true, undefined);
  });

  it("goes on past a tag deleted elsewhere, refreshes once and names a tag it could not restore", async () => {
    serve(request => {
      if (request.url.endsWith("/remove/")) {
        return removalAnswer([
          { tag: 7, photos: ["p1"] },
          { tag: 8, photos: ["p2"] },
          { tag: 9, photos: ["p3"] },
        ]);
      }
      if (request.url.includes("/8/")) return { status: 404, body: {} };
      if (request.url.includes("/7/")) return { status: 400, body: {} };
      return { status: 200, body: tag(9, "Rome") };
    });
    queryClient.setQueryData(tagKeys.list(), [row(7, "Italy"), row(9, "Rome")]);
    const remove = await mount(useRemoveFromTagMutation);
    await act(async () => {
      await remove().mutateAsync({ id: 7, name: "Italy", photos: ["p1", "p2", "p3"], count: 3, hasInside: true });
    });
    const refresh = vi.spyOn(queryClient, "invalidateQueries");
    await act(async () => {
      await undoOf()();
    });
    expect(sent.slice(1).map(({ url }) => url)).toEqual(["/api/tags/7/add/", "/api/tags/8/add/", "/api/tags/9/add/"]);
    expect(notified.undoIncomplete).toHaveBeenCalledWith(["Italy"]);
    expect(refresh.mock.calls.filter(([filters]) => filters?.queryKey === tagKeys.all)).toHaveLength(1);
  });
});
