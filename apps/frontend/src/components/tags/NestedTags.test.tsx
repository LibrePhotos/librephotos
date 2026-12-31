import type { TagListEntry } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { NestedTags, NewTag } from "./NestedTags";

type Created = { name: string; parent: number | null };

const stubs = vi.hoisted(() => ({
  create: vi.fn<(params: Created, done: { onSuccess?: () => void }) => void>(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    params,
    className,
    children,
  }: {
    params: { id: string };
    className?: string;
    children?: React.ReactNode;
  }) => (
    <a href={`/album/tags/${params.id}`} className={className}>
      {children}
    </a>
  ),
}));
vi.mock("../../api_client/tags/hooks", () => ({
  useFetchTagsQuery: () => ({ data: [{ id: 1, name: "Travel", parent: null }] }),
  useCreateTagMutation: () => ({ mutate: stubs.create, isPending: false }),
}));
vi.mock("../Tile", () => ({ Tile: () => <img alt="" /> }));

beforeAll(async () => {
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
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

let root: Root | undefined;

beforeEach(() => {
  stubs.create.mockReset();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
});

async function render(element: React.ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => defined(root).render(<MantineProvider env="test">{element}</MantineProvider>));
  return container;
}

const rome: TagListEntry = {
  id: 3,
  name: "Rome",
  parent: 2,
  photo_count: 4,
  total_photo_count: 4,
  child_count: 0,
  cover_photos: [],
};

const newTagButton = (container: HTMLElement) =>
  defined(
    Array.from(container.querySelectorAll("button")).find(button => button.textContent === i18n.t("tagalbum.newtag")),
    "the New tag button"
  );

async function createTag(container: HTMLElement, name: string) {
  await act(async () => newTagButton(container).click());
  const input = defined(container.querySelector<HTMLInputElement>("input"), "the name field");
  const setter = defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set);
  await act(async () => {
    setter.call(input, name);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}

describe("NestedTags", () => {
  it("shows each tag inside as a row that links to it, with its name and photo count", async () => {
    const container = await render(<NestedTags parentId={2} tags={[rome]} />);
    const row = defined(container.querySelector<HTMLAnchorElement>('a[href="/album/tags/3"]'), "the row");
    expect(row.textContent).toContain("Rome");
    expect(row.textContent).toContain(i18n.t("numberofphotos", { count: 4, number: 4 }));
  });

  it("creates a tag inside this one", async () => {
    const container = await render(<NestedTags parentId={2} tags={[rome]} />);
    await createTag(container, " Venice ");
    expect(stubs.create).toHaveBeenCalledWith({ name: "Venice", parent: 2 }, expect.anything());
  });
});

describe("NewTag at the top of the Tags list", () => {
  it("creates a top-level tag and gives focus back to New tag", async () => {
    stubs.create.mockImplementation((_, { onSuccess }) => onSuccess?.());
    const container = await render(<NewTag parentId={null} variant="header" />);
    await createTag(container, "Pets");
    expect(stubs.create).toHaveBeenCalledWith({ name: "Pets", parent: null }, expect.anything());
    await act(async () => {
      await new Promise(resolve => requestAnimationFrame(resolve));
    });
    expect(document.activeElement).toBe(newTagButton(container));
  });

  it("refuses a name another tag has", async () => {
    const container = await render(<NewTag parentId={null} variant="header" />);
    await createTag(container, "travel");
    expect(stubs.create).not.toHaveBeenCalled();
    expect(container.textContent).toContain(i18n.t("tagalbum.tagalreadyexists", { name: "travel" }));
  });
});
