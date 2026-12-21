import type { TagList } from "@librephotos/api-client";
import { tagKeys } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "../../../util/defined.test-utils";
import { usePhotoTagChangeMutation, useRemoveFromTagMutation } from "./useTagPhotosMutations";

const notified = vi.hoisted(() => ({
  removePhotosFromTag: vi.fn<(name: string, count: number, undo?: () => Promise<unknown>) => void>(),
}));

vi.mock("../../../service/notifications", () => ({
  notification: { removePhotosFromTag: notified.removePhotosFromTag, saveFailed: () => {} },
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
});

describe("useRemoveFromTagMutation", () => {
  it("takes picked photos off the tag and the tags inside it, and Undo puts them back", async () => {
    serve(request =>
      request.url.endsWith("/remove/")
        ? {
            status: 200,
            body: {
              ...tag(7, "Italy"),
              removed: [
                { tag: 7, photos: ["p1"] },
                { tag: 8, photos: ["p2"] },
                { tag: 9, photos: [] },
              ],
            },
          }
        : { status: 200, body: tag(7, "Italy") }
    );
    const remove = await mount(useRemoveFromTagMutation);
    await act(async () => {
      await remove().mutateAsync({ id: 7, name: "Italy", photos: ["p1", "p2"], count: 2 });
    });
    expect(defined(sent[0]).body).toEqual({ photos: ["p1", "p2"], include_descendants: true });
    const undo = defined(defined(notified.removePhotosFromTag.mock.calls[0])[2]);
    await act(async () => {
      await undo();
    });
    expect(sent.slice(1).map(({ url, body }) => ({ url, body }))).toEqual([
      { url: "/api/tags/7/add/", body: { photos: ["p1"] } },
      { url: "/api/tags/8/add/", body: { photos: ["p2"] } },
    ]);
  });

  it("sends Select all as the list's query and offers no Undo", async () => {
    serve(() => ({ status: 200, body: { ...tag(7, "Italy"), removed: [] } }));
    const remove = await mount(useRemoveFromTagMutation);
    await act(async () => {
      await remove().mutateAsync({
        id: 7,
        name: "Italy",
        photos: [],
        selectAll: { query: { tag: 7 }, excludedHashes: ["h"] },
        count: 40,
      });
    });
    expect(defined(sent[0]).body).toEqual({
      select_all: true,
      query: { tag: 7 },
      excluded_hashes: ["h"],
      include_descendants: true,
    });
    expect(notified.removePhotosFromTag).toHaveBeenCalledWith("Italy", 40, undefined);
  });
});
