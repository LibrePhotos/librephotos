import {
  ApiClientProvider,
  createApiClient,
  PhotoBookCreate,
  PigPhoto,
  type PhotoBookPhotoMap,
} from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { planBook, planKnownBook } from "./newBookPlan";
import { NewPhotoBookForm } from "./NewPhotoBookForm";

vi.mock("./finishedDocument", () => ({
  finishedDocument: async (plan: { document: unknown }) => plan.document,
}));

type Answer = Readonly<{ status: number; body: unknown }>;
const requests: { method: string; url: string; body: string }[] = [];
let answer: Answer = { status: 201, body: {} };

const BOOK_ID = "4f1c2d3e-0000-4000-8000-0000000000b1";
const FACED = "4f1c2d3e-0000-4000-8000-000000000002";
const KNOWN: PhotoBookPhotoMap = {
  [FACED]: {
    image_hash: "h1",
    thumbnail_version: 0,
    width: 3000,
    height: 2000,
    taken_at: "2026-07-02T10:00:00Z",
    place: "Bergen",
    caption: null,
    available: true,
    focus: { x: 0.7, y: 0.2 },
  },
};
const API = createApiClient({
  baseUrl: "",
  tokens: { getAccessToken: () => null, getRefreshToken: () => null, setAccessToken: () => {}, clearTokens: () => {} },
  fetch: async (input, init) => {
    requests.push({ method: init?.method ?? "GET", url: String(input), body: String(init?.body ?? "") });
    const photosAsked = String(input).endsWith("/photos/");
    return new Response(JSON.stringify(photosAsked ? { photos: KNOWN } : answer.body), {
      status: photosAsked ? 200 : answer.status,
      headers: { "content-type": "application/json" },
    });
  },
});

const photos = Array.from({ length: 40 }, (_, index) =>
  PigPhoto.parse({
    id: `4f1c2d3e-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    image_hash: `h${index}`,
    aspectRatio: index % 4 === 0 ? 0.75 : 1.5,
    date: `2026-07-${String((index % 28) + 1).padStart(2, "0")}T10:00:00Z`,
  })
);

let root: Root | null = null;
let container: HTMLDivElement;

async function renderForm(onCreated: (id: string) => void) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  await act(async () => {
    root?.render(
      <ApiClientProvider client={API}>
        <QueryClientProvider client={client}>
          <MantineProvider>
            <NewPhotoBookForm
              source={{ name: "Summer at sea", photos }}
              defaultTitle="Summer at sea"
              onCancel={() => {}}
              onCreated={onCreated}
            />
          </MantineProvider>
        </QueryClientProvider>
      </ApiClientProvider>
    );
  });
}

function radio(label: string): HTMLElement {
  const found = [...container.querySelectorAll<HTMLElement>("[role=radio]")].find(element =>
    element.textContent?.includes(label)
  );
  if (!found) throw new Error(`no ${label}`);
  return found;
}

async function submit() {
  const form = container.querySelector("form");
  await act(async () => {
    form?.requestSubmit();
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

beforeAll(async () => {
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
  await i18n.changeLanguage("en");
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  requests.length = 0;
});

describe("NewPhotoBookForm", () => {
  it("shows the pages fillBook makes for the current choices", async () => {
    await renderForm(() => {});
    const balanced = planBook(photos, {
      size: "square-21",
      density: "balanced",
      title: "Summer at sea",
      captions: true,
    });
    expect(container.textContent).toContain(`about ${balanced.document.pages.length} pages`);

    await act(async () => radio("Dense").click());
    const dense = planBook(photos, { size: "square-21", density: "dense", title: "Summer at sea", captions: true });
    expect(container.textContent).toContain(`about ${dense.document.pages.length} pages`);
    expect(container.textContent).toContain("From Summer at sea · 40 photos");
  });

  it("creates the book with the chosen size and density and hands back its id", async () => {
    const choices = { size: "a4-portrait", density: "airy", title: "Summer at sea", captions: true } as const;
    const expected = planKnownBook(photos, choices, KNOWN);
    answer = {
      status: 201,
      body: {
        id: BOOK_ID,
        title: "Summer at sea",
        size: "a4-portrait",
        page_count: expected.document.pages.length,
        photo_count: 40,
        cover: expected.document.pages[0],
        photos: {},
        version: 1,
        updated_at: "2026-12-18T10:00:00Z",
        document: expected.document,
      },
    };
    const created = vi.fn<(bookId: string) => void>();
    await renderForm(created);
    await act(async () => radio("A4 portrait").click());
    await act(async () => radio("Airy").click());
    await submit();

    const asked = requests.find(request => request.url.endsWith("/photos/"));
    expect(JSON.parse(asked?.body ?? "{}")).toEqual({ photo_ids: photos.map(photo => photo.id) });
    const post = requests.find(request => request.method === "POST" && !request.url.endsWith("/photos/"));
    expect(post?.url).toMatch(/\/photo-books\/$/);
    const payload = PhotoBookCreate.parse(JSON.parse(post?.body ?? "{}"));
    expect(payload).toEqual({ title: "Summer at sea", document: expected.document });
    const faced = payload.document.pages
      .flatMap(page => page.items)
      .find(item => item.kind === "photo" && item.photo_id === FACED);
    expect(faced).toMatchObject({ focus_x: 0.7, focus_y: 0.2 });
    expect(created).toHaveBeenCalledWith(BOOK_ID);
  });

  it("says in one line why the server refused the book", async () => {
    answer = { status: 400, body: { errors: [{ code: "unknown_photo", message: "x", field: "photo_id" }] } };
    const created = vi.fn<(bookId: string) => void>();
    await renderForm(created);
    await submit();

    expect(container.querySelector("[role=alert]")?.textContent).toBe("A photo is not yours or is a video");
    expect(created).not.toHaveBeenCalled();
  });
});
