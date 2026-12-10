import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { SmartTagDrawer } from "./SmartTagDrawer";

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

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await act(async () => {
    root.render(
      <MantineProvider>
        <QueryClientProvider client={client}>
          <SmartTagDrawer tagId="7" tagName="kingfisher" opened onClose={() => {}} />
        </QueryClientProvider>
      </MantineProvider>
    );
  });
  await act(async () => {
    await Promise.resolve();
  });
}

function button(name: string, index = 0): HTMLButtonElement {
  const found = [...document.querySelectorAll<HTMLButtonElement>("button")].filter(
    element => element.getAttribute("aria-label") === name || element.textContent?.trim() === name
  );
  const element = found[index];
  if (!element) throw new Error(`no button ${name}`);
  return element;
}

describe("SmartTagDrawer", () => {
  it("shows the suggestions with their probability", async () => {
    await mount();

    expect(document.body.textContent).toContain("97%");
    expect(document.body.textContent).toContain("42%");
  });

  it("sends the photos marked yes and no", async () => {
    await mount();

    await act(async () => button("Belongs to this tag", 0).click());
    await act(async () => button("Does not belong to this tag", 1).click());
    await act(async () => button("Save 2 answers").click());

    expect(stubs.post).toHaveBeenCalledWith("/tags/7/review/", { confirmed: ["aaa"], rejected: ["bbb"] });
  });

  it("rejects every unanswered photo with None of the others match", async () => {
    await mount();

    await act(async () => button("Belongs to this tag", 0).click());
    await act(async () => button("None of the others match").click());

    expect(stubs.post).toHaveBeenCalledWith("/tags/7/review/", { confirmed: ["aaa"], rejected: ["bbb"] });
  });

  it("turns on adding matching photos automatically", async () => {
    await mount();

    const toggle = document.querySelector<HTMLInputElement>("input[type=checkbox]");
    await act(async () => toggle?.click());

    expect(stubs.patch).toHaveBeenCalledWith("/tags/7/smart/", { auto_apply: true });
  });

  it("cannot add photos automatically before the tag has enough of them", async () => {
    stubs.get.mockImplementation(async endpoint =>
      endpoint.includes("suggestions") ? { calibrated: false, results: [] } : smart({ examples: 2, calibrated: false })
    );
    await mount();

    expect(document.querySelector<HTMLInputElement>("input[type=checkbox]")?.disabled).toBe(true);
    expect(document.body.textContent).toContain("Needs at least 5 photos in the tag; it has 2.");
  });

  it("cannot add photos automatically before a round of answers", async () => {
    stubs.get.mockImplementation(async endpoint =>
      endpoint.includes("suggestions") ? suggestions : smart({ rejections: 0 })
    );
    await mount();

    expect(document.querySelector<HTMLInputElement>("input[type=checkbox]")?.disabled).toBe(true);
    expect(document.body.textContent).toContain("Answer one round of suggestions first");
  });
});
