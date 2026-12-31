import type { Tag, TagList } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoTagChange } from "../../api_client/tags/types";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { makePhoto } from "./photoFixture.test-utils";
import { TagsSection } from "./TagsSection";

type Settle = { resolve: (tag: Tag) => void; reject: (error: Error) => void };

const stubs = vi.hoisted(() => ({
  keywords: undefined as string[] | null | undefined,
  tags: [] as TagList,
  allTags: [] as TagList,
  user: undefined as { save_metadata_to_disk: string } | undefined,
  change: vi.fn<(change: PhotoTagChange) => Promise<Tag>>(),
}));

vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user }),
}));
vi.mock("../../api_client/photos/hooks", () => ({
  useFetchPhotoMetadataQuery: () => ({
    data: stubs.keywords === undefined ? undefined : { keywords: stubs.keywords },
  }),
}));
vi.mock("../../api_client/tags/hooks", () => ({
  useFetchPhotoTagsQuery: () => ({ data: stubs.tags }),
  useFetchTagsQuery: () => ({ data: stubs.allTags }),
  usePhotoTagChangeMutation: () => ({ mutateAsync: stubs.change }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn<(options: { to: string }) => void>() }));
vi.mock("./WriteBackHint", () => ({
  WriteBackHint: ({ field }: { field: string }) => <span data-write-back-hint={field} />,
}));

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
  Element.prototype.scrollIntoView = () => {};
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  await i18n.changeLanguage("en");
});

const mounted: Array<() => Promise<void>> = [];
let settles: Settle[] = [];

const tag = (id: number, name: string, parent: number | null = null) => ({
  id,
  name,
  photo_count: 1,
  parent,
  cover_photos: [],
  child_count: 0,
});

beforeEach(() => {
  stubs.keywords = [];
  stubs.tags = [];
  stubs.allTags = [];
  stubs.user = { save_metadata_to_disk: "OFF" };
  settles = [];
  stubs.change.mockReset().mockImplementation(
    () =>
      new Promise<Tag>((resolve, reject) => {
        settles.push({ resolve, reject });
      })
  );
});

afterEach(async () => {
  while (mounted.length) await defined(mounted.pop())();
});

async function renderTags(props: Partial<React.ComponentProps<typeof TagsSection>> = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = (photo: string) =>
    act(async () => {
      root.render(
        <MantineProvider env="test">
          <TagsSection photoDetail={makePhoto({ id: photo, image_hash: photo })} {...props} />
        </MantineProvider>
      );
    });
  await render("a");
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return { container, showPhoto: render };
}

const markerLabel = () => i18n.t("lightbox.sidebar.tagFromFile");
const pills = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>(".mantine-Pill-root"));
const pillNames = (container: HTMLElement) => pills(container).map(pill => pill.textContent?.trim());
const pending = (container: HTMLElement) =>
  pills(container)
    .filter(pill => pill.hasAttribute("data-pending"))
    .map(pill => pill.textContent?.trim());
const markers = (container: HTMLElement) =>
  Object.fromEntries(
    pills(container).map(pill => [
      pill.textContent?.trim(),
      pill.querySelector(`[role="img"][aria-label="${markerLabel()}"]`) !== null,
    ])
  );
const input = (container: HTMLElement) => defined(container.querySelector<HTMLInputElement>("input"), "the input");

async function type(container: HTMLElement, text: string) {
  const field = input(container);
  const setter = defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set);
  await act(async () => {
    field.focus();
    setter.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function press(container: HTMLElement, key: string) {
  await act(async () => {
    input(container).dispatchEvent(new KeyboardEvent("keydown", { key, code: key, bubbles: true }));
  });
}

async function addTag(container: HTMLElement, name: string) {
  await type(container, name);
  await press(container, "Enter");
}

const optionTexts = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).map(option => option.textContent?.trim());
const createLabel = (name: string) => i18n.t("tagpicker.create", { name });

const removeButton = (container: HTMLElement, name: string) =>
  defined(
    container.querySelector<HTMLButtonElement>(
      `button[aria-label="${i18n.t("lightbox.sidebar.removeTag", { name })}"]`
    ),
    `the × of ${name}`
  );

describe("TagsSection editing live", () => {
  it("has no pencil and no Save: an Add tag field is always there", async () => {
    const { container } = await renderTags();
    expect(input(container).getAttribute("aria-label")).toBe(i18n.t("lightbox.sidebar.addTag"));
    expect(container.querySelector(`button[aria-label="${i18n.t("lightbox.sidebar.save")}"]`)).toBeNull();
  });

  it("adds a typed tag on Enter at once, shown as pending until the server answers", async () => {
    stubs.allTags = [tag(5, "beach")];
    const { container } = await renderTags();
    await addTag(container, "beach");

    expect(stubs.change).toHaveBeenCalledWith({ photoId: "a", kind: "add", name: "beach", tag: tag(5, "beach") });
    expect(pending(container)).toEqual(["beach"]);
    expect(input(container).value).toBe("");

    stubs.tags = [tag(5, "beach")];
    await act(async () => defined(settles[0]).resolve(tag(5, "beach")));
    expect(pillNames(container)).toEqual(["beach"]);
    expect(pending(container)).toEqual([]);
  });

  it("removes a tag with its ×, which the keyboard reaches and names", async () => {
    stubs.tags = [tag(1, "family")];
    const { container } = await renderTags();
    const button = removeButton(container, "family");
    expect(button.tabIndex).toBe(0);
    expect(button.hasAttribute("aria-hidden")).toBe(false);

    await act(async () => button.click());
    expect(stubs.change).toHaveBeenCalledWith({ photoId: "a", kind: "remove", tag: tag(1, "family") });
    expect(pending(container)).toEqual(["family"]);
  });

  it("puts the pill back as the server has it when a change fails", async () => {
    stubs.tags = [tag(1, "family")];
    const { container } = await renderTags();
    await act(async () => removeButton(container, "family").click());
    await addTag(container, "sunset");
    expect(pillNames(container)).toEqual(["family", "sunset"]);

    await act(async () => {
      settles.forEach(settle => settle.reject(new Error("refused")));
    });
    expect(pillNames(container)).toEqual(["family"]);
    expect(pending(container)).toEqual([]);
  });

  it("keeps two changes for different tags in flight at once", async () => {
    stubs.tags = [tag(1, "family")];
    const { container } = await renderTags();
    await addTag(container, "sunset");
    await act(async () => removeButton(container, "family").click());

    expect(stubs.change).toHaveBeenCalledTimes(2);
    expect(pending(container)).toEqual(["family", "sunset"]);
  });

  it("sends a change for the photo it was made on, also when the next photo shows before the answer", async () => {
    const { container, showPhoto } = await renderTags();
    await addTag(container, "sunset");
    await showPhoto("b");

    expect(pillNames(container)).toEqual([]);
    await act(async () => defined(settles[0]).resolve(tag(9, "sunset")));
    expect(stubs.change).toHaveBeenCalledTimes(1);
    expect(defined(stubs.change.mock.calls[0])[0].photoId).toBe("a");
    expect(pillNames(container)).toEqual([]);
  });

  it("Enter on a partial match adds the matching tag, never a new tag named after the typed text", async () => {
    stubs.allTags = [tag(1, "Travel"), tag(2, "Italy", 1), tag(3, "Venice", 2)];
    const { container } = await renderTags();
    await addTag(container, "ven");
    expect(stubs.change).toHaveBeenCalledWith({ photoId: "a", kind: "add", name: "Venice", tag: tag(3, "Venice", 2) });
  });

  it("finds a nested tag by a step of its path, and offers Create only when no tag has the typed name", async () => {
    stubs.allTags = [tag(1, "Travel"), tag(2, "Italy", 1), tag(3, "Rome", 2), tag(4, "Food")];
    const { container } = await renderTags();
    await type(container, "trav");
    expect(optionTexts()).toEqual(["Travel", "Travel › Italy", "Travel › Italy › Rome", createLabel("trav")]);
    await type(container, "rome");
    expect(optionTexts()).toEqual(["Travel › Italy › Rome"]);
  });

  it("creates a tag only from the Create row, which Enter takes when nothing matches", async () => {
    stubs.allTags = [tag(4, "Food")];
    const { container } = await renderTags();
    await type(container, "Colosseum");
    expect(optionTexts()).toEqual([createLabel("Colosseum")]);
    await press(container, "Enter");
    expect(stubs.change).toHaveBeenCalledWith({ photoId: "a", kind: "add", name: "Colosseum", tag: undefined });
  });

  it("moves focus to the next pill's × after a removal, else to the Add tag field", async () => {
    stubs.tags = [tag(1, "beach"), tag(2, "family")];
    const { container } = await renderTags();
    await act(async () => removeButton(container, "beach").click());
    expect(document.activeElement).toBe(removeButton(container, "family"));
    await act(async () => removeButton(container, "family").click());
    expect(document.activeElement).toBe(input(container));
  });

  it("Escape in the empty field leaves it and reaches the viewer, as before", async () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    const heard = vi.fn<(event: KeyboardEvent) => void>();
    dialog.addEventListener("keydown", heard);
    const { container } = await renderTags();
    dialog.appendChild(container);
    await act(async () => input(container).focus());
    await press(container, "Escape");
    expect(heard.mock.calls.map(([event]) => event.target)).toContain(dialog);
    expect(document.activeElement).not.toBe(input(container));
    dialog.remove();
  });

  it("lists the pills by name", async () => {
    stubs.tags = [tag(2, "sunset"), tag(1, "Beach")];
    const { container } = await renderTags();
    expect(pillNames(container)).toEqual(["Beach", "sunset"]);
  });

  it("Escape closes the list, then clears what is typed, and Backspace in the empty field removes nothing", async () => {
    stubs.tags = [tag(1, "family")];
    const { container } = await renderTags();
    await type(container, "sun");
    await press(container, "Escape");
    expect(input(container).value).toBe("sun");
    await press(container, "Escape");
    expect(input(container).value).toBe("");

    await press(container, "Backspace");
    expect(stubs.change).not.toHaveBeenCalled();
    expect(pillNames(container)).toEqual(["family"]);
  });

  it("does not add a tag the photo already has", async () => {
    stubs.tags = [tag(1, "family")];
    const { container } = await renderTags();
    await addTag(container, "family");
    expect(stubs.change).not.toHaveBeenCalled();
  });

  it("shows a nested tag's path before its name in the suggestions", async () => {
    stubs.allTags = [tag(1, "Travel"), tag(2, "Italy", 1), tag(3, "Rome", 2)];
    await type((await renderTags()).container, "Ro");
    const option = defined(document.querySelector<HTMLElement>('[role="option"]'), "an option");
    expect(option.textContent).toBe("Travel › Italy › Rome");
  });
});

describe("TagsSection's file marker", () => {
  it("marks a tag that came from the file's keywords, not one added by hand", async () => {
    stubs.tags = [tag(1, "family"), tag(2, "Beach")];
    stubs.keywords = [" beach ", "Portugal"];
    const { container } = await renderTags();
    expect(markers(container)).toEqual({ family: false, Beach: true });
  });

  it("shows no marker while the photo's keywords are still loading", async () => {
    stubs.tags = [tag(2, "beach")];
    stubs.keywords = undefined;
    const { container } = await renderTags();
    expect(markers(container)).toEqual({ beach: false });
  });

  it("explains the marker and where changes go while the field is in use", async () => {
    stubs.tags = [tag(2, "beach")];
    stubs.keywords = ["beach"];
    const { container } = await renderTags();
    expect(container.textContent).not.toContain(i18n.t("lightbox.sidebar.tagsFromFileHint"));
    expect(container.querySelector("[data-write-back-hint]")).toBeNull();

    await act(async () => {
      input(container).dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    expect(container.textContent).toContain(i18n.t("lightbox.sidebar.tagsFromFileHint"));
    expect(container.querySelector("[data-write-back-hint]")?.getAttribute("data-write-back-hint")).toBe("tags");
  });

  it("says a removed file tag stays removed once tags are written to files (#2289)", async () => {
    stubs.tags = [tag(2, "beach")];
    stubs.keywords = ["beach"];
    stubs.user = { save_metadata_to_disk: "SIDECAR_FILE" };
    const { container } = await renderTags();
    await act(async () => {
      input(container).dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    expect(container.textContent).toContain(i18n.t("lightbox.sidebar.tagsFromFileHintWritten"));
  });

  it("shows a card's heading in place of its own", async () => {
    const { container } = await renderTags({ heading: <h2>Tags card</h2> });
    expect(container.querySelector("h2")?.textContent).toBe("Tags card");
    expect(container.querySelector("h4")).toBeNull();
  });
});
