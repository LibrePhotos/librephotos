import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import type { LightboxExtras, LightboxItem } from "../lightbox/lightbox.types";
import { SmartTagReview } from "./SmartTagReview";

const stubs = vi.hoisted(() => ({
  get: vi.fn<(endpoint: string) => Promise<unknown>>(),
  post: vi.fn<(endpoint: string, data?: unknown) => Promise<unknown>>(),
  patch: vi.fn<(endpoint: string, data?: unknown) => Promise<unknown>>(),
}));

vi.mock("../../api_client/api", async importOriginal => ({
  ...(await importOriginal<typeof import("../../api_client/api")>()),
  apiClient: {
    get: (...args: Parameters<typeof stubs.get>) => stubs.get(...args),
    post: (...args: Parameters<typeof stubs.post>) => stubs.post(...args),
    patch: (...args: Parameters<typeof stubs.patch>) => stubs.patch(...args),
  },
}));

vi.mock("../lightbox", () => ({
  Lightbox: ({
    idx2hash,
    selectedImage,
    extrasOf,
    onCloseRequest,
  }: {
    idx2hash: LightboxItem[];
    selectedImage: string;
    extrasOf: (item: LightboxItem, photo: null) => LightboxExtras | null;
    onCloseRequest: () => void;
  }) => {
    const item = idx2hash.find(candidate => candidate.id === selectedImage);
    return (
      <div data-testid="lightbox" data-shown={selectedImage}>
        <button type="button" onClick={onCloseRequest}>
          Close lightbox
        </button>
        {item && extrasOf(item, null)?.footer}
      </div>
    );
  },
}));

const smart = (overrides: Record<string, unknown> = {}) => ({
  auto_apply: false,
  threshold: 0.95,
  calibrated: true,
  examples: 6,
  rejections: 1,
  automatic: 0,
  min_examples: 5,
  ...overrides,
});

const suggestions = {
  calibrated: true,
  results: [
    { image_hash: "aaa", video: false, score: 0.97 },
    { image_hash: "bbb", video: false, score: 0.42 },
  ],
};

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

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

beforeEach(() => {
  vi.clearAllMocks();
  stubs.get.mockImplementation(async endpoint => (endpoint.includes("suggestions") ? suggestions : smart()));
  stubs.post.mockResolvedValue(smart({ examples: 7, rejections: 1 }));
  stubs.patch.mockResolvedValue(smart({ auto_apply: true }));
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const onClose = vi.fn<() => void>();

const shown = () => document.querySelector("[data-testid=lightbox]")?.getAttribute("data-shown") ?? undefined;

async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

async function until(ready: () => boolean) {
  for (let attempt = 0; attempt < 100 && !ready(); attempt += 1) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 10));
    });
  }
}

const checkbox = () => document.querySelector<HTMLInputElement>("input[type=checkbox]");

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await act(async () => {
    root.render(
      <MantineProvider>
        <QueryClientProvider client={client}>
          <SmartTagReview tagId="7" tagName="kingfisher" onClose={onClose} />
        </QueryClientProvider>
      </MantineProvider>
    );
  });
  await until(() => shown() !== undefined || checkbox() !== null);
}

function button(name: string): HTMLButtonElement {
  const element = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    candidate => candidate.textContent?.trim() === name
  );
  if (!element) throw new Error(`no button ${name}`);
  return element;
}

describe("SmartTagReview", () => {
  it("asks about one suggestion at a time, with how sure it is", async () => {
    await mount();

    expect(shown()).toBe("aaa");
    expect(document.body.textContent).toContain("Does this belong to “kingfisher”?");
    expect(document.body.textContent).toContain("1 of 2");
    expect(document.body.textContent).toContain("97% sure");
  });

  it("saves each answer at once and moves on to the next photo", async () => {
    await mount();

    await act(async () => button("Belongs").click());
    await settle();

    expect(stubs.post).toHaveBeenCalledWith("/tags/7/review/", { confirmed: ["aaa"], rejected: [] });
    expect(shown()).toBe("bbb");
  });

  it("answers with the c and x keys", async () => {
    await mount();

    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "x", code: "KeyX", bubbles: true }));
    });
    await settle();

    expect(stubs.post).toHaveBeenCalledWith("/tags/7/review/", { confirmed: [], rejected: ["aaa"] });
  });

  it("ends the round with the counts and the automatic tagging settings", async () => {
    await mount();

    await act(async () => button("Belongs").click());
    await act(async () => button("Not this").click());
    await until(() => checkbox() !== null);

    expect(shown()).toBeUndefined();
    expect(document.body.textContent).toContain("1 belong, 1 not this.");
    const toggle = checkbox();
    await act(async () => toggle?.click());
    expect(stubs.patch).toHaveBeenCalledWith("/tags/7/smart/", { auto_apply: true });
  });

  it("starts another round with fresh suggestions", async () => {
    await mount();
    await act(async () => button("Belongs").click());
    await act(async () => button("Not this").click());
    await settle();
    stubs.get.mockImplementation(async endpoint =>
      endpoint.includes("suggestions")
        ? { calibrated: true, results: [{ image_hash: "ccc", video: false, score: 0.8 }] }
        : smart()
    );

    await act(async () => button("Another round").click());
    await until(() => shown() === "ccc");

    expect(shown()).toBe("ccc");
  });

  it("closes without a summary when nothing was answered", async () => {
    await mount();

    await act(async () => button("Close lightbox").click());

    expect(onClose).toHaveBeenCalled();
  });

  it("cannot add photos automatically before the tag has enough of them", async () => {
    stubs.get.mockImplementation(async endpoint =>
      endpoint.includes("suggestions") ? { calibrated: false, results: [] } : smart({ examples: 2, calibrated: false })
    );
    await mount();

    expect(checkbox()?.disabled).toBe(true);
    expect(document.body.textContent).toContain("Needs at least 5 photos in the tag; it has 2.");
  });

  it("cannot add photos automatically before a round of answers", async () => {
    stubs.get.mockImplementation(async endpoint =>
      endpoint.includes("suggestions") ? { calibrated: true, results: [] } : smart({ rejections: 0 })
    );
    await mount();

    expect(checkbox()?.disabled).toBe(true);
    expect(document.body.textContent).toContain("Answer one round of suggestions first");
  });
});
