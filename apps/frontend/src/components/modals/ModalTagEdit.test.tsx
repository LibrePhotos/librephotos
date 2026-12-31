/**
 * The bulk tag dialog: type comma-separated names, hit Add, and every selected
 * photo gets every tag.
 *
 * What is worth guarding here is the request shape, because the dialog is the
 * only place that fans one typed line out over several endpoints:
 *   - a name the account already owns must not be re-created,
 *   - a new name is POSTed to /tags/ once and then used by id,
 *   - each name gets exactly one /tags/<id>/add/ call carrying the whole
 *     selection, not one call per photo,
 *   - after select all the selection is the query and the photos left out of it.
 */
import { Media } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { SHEET_QUERY } from "../../theme/menuTheme";
import { defined } from "../../util/defined.test-utils";
import { ModalTagEdit } from "./ModalTagEdit";

const stubs = vi.hoisted(() => ({
  // Shaped like apiClient.post
  post: vi.fn<(endpoint: string, data?: unknown) => Promise<unknown>>(),
  tags: [
    { id: 7, name: "beach", photo_count: 2, cover_photos: [], parent: null },
    { id: 8, name: "holiday", photo_count: 5, cover_photos: [], parent: null },
  ],
  taggedPhotos: vi.fn<(names: string[], numberOfPhotos: number) => void>(),
}));

vi.mock("../../api_client/urls", () => ({ serverAddress: "" }));
vi.mock("../../service/notifications", () => ({
  notification: new Proxy(
    {},
    {
      get: (_target, name) => (name === "taggedPhotos" ? stubs.taggedPhotos : () => {}),
    }
  ),
}));
vi.mock("../../api_client/tags/hooks/useFetchTagsQuery", () => ({
  useFetchTagsQuery: () => ({ data: stubs.tags }),
}));
vi.mock("../../api_client/api", () => ({
  apiClient: { post: stubs.post },
  queryClient: {
    invalidateQueries: () => {},
    // The cached list is the shortcut past a create request.
    getQueryData: () => stubs.tags,
  },
}));

let phone = false;

beforeAll(async () => {
  // jsdom has no matchMedia, MantineProvider needs it
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: phone && query === SHEET_QUERY,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
  // jsdom has no ResizeObserver, the modal needs it
  globalThis.ResizeObserver = class {
    observe() {}

    unobserve() {}

    disconnect() {}
  };
  Element.prototype.scrollIntoView = () => {};
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  stubs.post.mockReset();
  stubs.post.mockResolvedValue({ id: 99, name: "new", photo_count: 0 });
  stubs.taggedPhotos.mockReset();
});

const selection = [
  { id: "photo-1", image_hash: "a".repeat(32), type: Media.IMAGE },
  { id: "photo-2", image_hash: "b".repeat(32), type: Media.VIDEO },
];

/** React tracks the previous value on the node itself, so plain assignment is swallowed. */
function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function tagInput(): HTMLInputElement {
  const input = document.querySelector("input");
  if (!input) throw new Error("the tag input is not rendered");
  return input;
}

function pressKey(key: string) {
  tagInput().dispatchEvent(new KeyboardEvent("keydown", { key, code: key === "," ? "Comma" : key, bubbles: true }));
}

function addButton(): HTMLButtonElement {
  const button = Array.from(document.querySelectorAll("button")).find(element => element.textContent === "Add tags");
  if (!button) throw new Error("the Add tags button is not rendered");
  return button;
}

type RenderOptions = {
  selection?: React.ComponentProps<typeof ModalTagEdit>["selection"];
};

async function renderModal(options: RenderOptions = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  let closed = false;

  function Harness() {
    const [isOpen, { set: setIsOpen }] = useDisclosure(true);
    return (
      <ModalTagEdit
        isOpen={isOpen}
        onRequestClose={() => {
          closed = true;
          setIsOpen(false);
        }}
        selection={options.selection ?? { kind: "some", items: selection }}
      />
    );
  }

  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
        <MantineProvider>
          <Harness />
        </MantineProvider>
      </QueryClientProvider>
    );
  });

  return {
    /**
     * Type a line the way the user does. TagsInput turns text into a pill on
     * the keydown of a split char, so a comma has to arrive as a keystroke --
     * assigning the whole line at once would leave it as one long tag.
     */
    async type(line: string) {
      const segments = line.split(",");
      for (let index = 0; index < segments.length; index += 1) {
        await act(async () => {
          setInputValue(tagInput(), defined(segments[index], "the tag segment"));
        });
        if (index < segments.length - 1) {
          await act(async () => {
            pressKey(",");
          });
        }
      }
    },
    async pressEnter() {
      await act(async () => {
        pressKey("Enter");
      });
    },
    async submit() {
      await act(async () => {
        addButton().click();
      });
    },
    wasClosed: () => closed,
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe("ModalTagEdit", () => {
  it("reuses a tag the account already owns instead of creating it again", async () => {
    const modal = await renderModal();
    await modal.type("beach,");
    await modal.submit();

    expect(stubs.post).toHaveBeenCalledTimes(1);
    expect(stubs.post).toHaveBeenCalledWith("/tags/7/add/", {
      photos: ["photo-1", "photo-2"],
    });
    await modal.unmount();
  });

  it("creates a tag it has never seen, then tags with the id it got back", async () => {
    stubs.post.mockResolvedValueOnce({ id: 42, name: "sunset", photo_count: 0 });

    const modal = await renderModal();
    await modal.type("sunset,");
    await modal.submit();

    expect(stubs.post.mock.calls[0]).toEqual(["/tags/", { name: "sunset" }]);
    expect(stubs.post.mock.calls[1]).toEqual(["/tags/42/add/", { photos: ["photo-1", "photo-2"] }]);
    await modal.unmount();
  });

  it("splits a comma-separated line into one add per tag, each with the whole selection", async () => {
    const modal = await renderModal();
    await modal.type("beach, holiday,");
    await modal.submit();

    expect(stubs.post.mock.calls).toEqual([
      ["/tags/7/add/", { photos: ["photo-1", "photo-2"] }],
      ["/tags/8/add/", { photos: ["photo-1", "photo-2"] }],
    ]);
    await modal.unmount();
  });

  it("trims and dedupes what was typed", async () => {
    const modal = await renderModal();
    await modal.type("  beach , beach,");
    await modal.submit();

    expect(stubs.post.mock.calls).toEqual([["/tags/7/add/", { photos: ["photo-1", "photo-2"] }]]);
    await modal.unmount();
  });

  it("sends the select-all payload instead of a photo list, with the unchecked photos excluded", async () => {
    const modal = await renderModal({
      selection: { kind: "all", query: { person: 3 }, excluded: selection, leftOut: selection.length, total: 150000 },
    });
    await modal.type("beach,");
    await modal.submit();

    expect(stubs.post).toHaveBeenCalledWith("/tags/7/add/", {
      select_all: true,
      query: { person: 3 },
      excluded_hashes: ["a".repeat(32), "b".repeat(32)],
    });
    await modal.unmount();
  });

  it("reports the edit once, however many tags it applied", async () => {
    const modal = await renderModal();
    await modal.type("beach, holiday,");
    await modal.submit();

    expect(stubs.taggedPhotos).toHaveBeenCalledTimes(1);
    expect(stubs.taggedPhotos).toHaveBeenCalledWith(["beach", "holiday"], 2);
    await modal.unmount();
  });

  it("keeps the dialog open when the save fails, so the typing is not lost", async () => {
    stubs.post.mockRejectedValueOnce(new Error("boom"));

    const modal = await renderModal();
    await modal.type("beach,");
    await modal.submit();

    expect(modal.wasClosed()).toBe(false);
    expect(stubs.taggedPhotos).not.toHaveBeenCalled();
    await modal.unmount();
  });

  it("takes a tag that was typed but never committed to a pill", async () => {
    // The most common case of all: one tag, no comma, straight to the button.
    const modal = await renderModal();
    await modal.type("beach");
    await modal.submit();

    expect(stubs.post.mock.calls).toEqual([["/tags/7/add/", { photos: ["photo-1", "photo-2"] }]]);
    await modal.unmount();
  });

  it("submits on Enter once the box is empty, and not while a name is still being typed", async () => {
    const modal = await renderModal();
    await modal.type("beach");
    // This Enter is TagsInput committing the pill, not a submit.
    await modal.pressEnter();
    expect(stubs.post).not.toHaveBeenCalled();

    await modal.pressEnter();
    expect(stubs.post.mock.calls).toEqual([["/tags/7/add/", { photos: ["photo-1", "photo-2"] }]]);
    await modal.unmount();
  });

  it("will not fire with nothing typed", async () => {
    const modal = await renderModal();
    await modal.submit();

    expect(stubs.post).not.toHaveBeenCalled();
    await modal.unmount();
  });

  it("takes the highlighted tag on a comma or Enter, so a partial name never makes a new tag", async () => {
    const modal = await renderModal();
    await modal.type("hol,");
    await act(async () => {
      setInputValue(tagInput(), "bea");
    });
    await modal.pressEnter();
    await modal.submit();

    expect(stubs.post.mock.calls).toEqual([
      ["/tags/8/add/", { photos: ["photo-1", "photo-2"] }],
      ["/tags/7/add/", { photos: ["photo-1", "photo-2"] }],
    ]);
    await modal.unmount();
  });

  it("resolves a name still in the box the way Enter would", async () => {
    const modal = await renderModal();
    await modal.type("hol");
    await modal.submit();

    expect(stubs.post.mock.calls).toEqual([["/tags/8/add/", { photos: ["photo-1", "photo-2"] }]]);
    await modal.unmount();
  });

  it("rule 7: shows its suggestions inside the dialog above its buttons, so they never cover them, with a Create row", async () => {
    const modal = await renderModal();
    await modal.type("sun");
    const list = defined(document.querySelector<HTMLElement>('[role="listbox"]'), "the suggestions");
    const body = defined(document.querySelector<HTMLElement>(".mantine-Modal-body"), "the dialog body");
    expect(body.contains(list)).toBe(true);
    expect(list.compareDocumentPosition(addButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(list.textContent).toContain(i18n.t("tagpicker.create", { name: "sun" }));
    await modal.unmount();
  });

  it("rule 10: on a phone the field is not focused as the sheet opens, and the list stays inside the sheet", async () => {
    phone = true;
    try {
      const modal = await renderModal();
      expect(tagInput().hasAttribute("data-autofocus")).toBe(false);
      expect(document.querySelector('[role="listbox"]')).toBeNull();
      await modal.type("sun");
      const list = defined(document.querySelector<HTMLElement>('[role="listbox"]'), "the suggestions");
      expect(defined(document.querySelector(".mantine-Modal-body")).contains(list)).toBe(true);
      await modal.unmount();
    } finally {
      phone = false;
    }
  });

  it("puts the pills' × in the tab order, named after the tag", async () => {
    const modal = await renderModal();
    await modal.type("beach,");
    const remove = defined(
      document.querySelector<HTMLButtonElement>(
        `button[aria-label="${i18n.t("lightbox.sidebar.removeTag", { name: "beach" })}"]`
      )
    );
    expect(remove.tabIndex).toBe(0);
    await act(async () => remove.click());
    expect(document.querySelector(".mantine-Pill-root")).toBeNull();
    await modal.unmount();
  });
});
