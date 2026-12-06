/**
 * The caption editor. Cancel used to only hide the buttons: the editor stayed
 * typeable, kept the unsaved draft on screen as if it were saved, and carried
 * both over to the next photo.
 */
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import captionInputClasses from "./CaptionInput.module.css";
import { captionInput, Description } from "./Description";
import hashtagClasses from "./Hashtag.module.css";
import { createUnsavedDrafts, UnsavedDraftsContext } from "./unsavedDrafts";

type SaveCallbacks = { onSuccess?: () => void; onError?: (error: unknown) => void };
const saveCaption = vi.fn<(variables: { id: string; caption: string }, callbacks?: SaveCallbacks) => void>();

/** Settles the newest save as the server would. */
async function settleSave(outcome: "saved" | "failed") {
  const callbacks = defined(saveCaption.mock.calls.at(-1))[1];
  await act(async () => {
    if (outcome === "saved") callbacks?.onSuccess?.();
    else callbacks?.onError?.(new Error("refused"));
  });
}
const navigate = vi.hoisted(() => vi.fn<(options: { to: string }) => void>());
const fetchThingsAlbums = vi.hoisted(() => vi.fn(() => ({ data: [] })));

vi.mock("../../api_client/albums/hooks", () => ({
  useFetchThingsAlbumsQuery: fetchThingsAlbums,
}));
vi.mock("../../api_client/photos/hooks", () => ({
  useSavePhotoCaptionMutation: () => ({ mutate: saveCaption }),
  useGenerateImageToTextCaptionMutation: () => ({ mutate: vi.fn<(...args: unknown[]) => void>(), isPending: false }),
}));
vi.mock("../../api_client/settings/hooks", () => ({
  useGetSettingsQuery: () => ({ data: undefined }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
// The hint reads the user's settings; WriteBackHint.test.tsx covers its texts (#2281).
vi.mock("./WriteBackHint", () => ({
  WriteBackHint: ({ field }: { field: string }) => <span data-write-back-hint={field} />,
}));

type DescribedPhoto = React.ComponentProps<typeof Description>["photoDetail"];

const photo = (hash: string, caption: string, extra: Record<string, unknown> = {}): DescribedPhoto => ({
  image_hash: hash,
  captions_json: { user_caption: caption, ...extra },
});

beforeAll(async () => {
  // jsdom has no matchMedia, MantineProvider needs it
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
  // The editor is a chunk of its own, which the lightbox prefetches: loaded first here too.
  await captionInput.preload();
});

beforeEach(() => {
  document.body.innerHTML = "";
  saveCaption.mockReset();
  navigate.mockReset();
});

function mount() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  return { container, root: createRoot(container) };
}

async function render(
  root: Root,
  photoDetail: DescribedPhoto,
  isPublic = false,
  props: Partial<React.ComponentProps<typeof Description>> = {},
  drafts = createUnsavedDrafts()
) {
  await act(async () => {
    root.render(
      <MantineProvider>
        <UnsavedDraftsContext.Provider value={drafts}>
          <Description photoDetail={photoDetail} isPublic={isPublic} {...props} />
        </UnsavedDraftsContext.Provider>
      </MantineProvider>
    );
  });
}

/** The caption as text, as it shows while it is not edited; undefined while the editor is open. */
const shownCaption = (container: HTMLElement) => container.querySelector("[class*=captionText]")?.textContent;

const editorElement = (container: HTMLElement) => defined(container.querySelector("textarea"));

const setTextareaValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;

async function type(container: HTMLElement, text: string) {
  const element = editorElement(container);
  await act(async () => {
    setTextareaValue?.call(element, element.value + text);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function clickLabelled(container: HTMLElement, label: string) {
  const button = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  expect(button, label).toBeTruthy();
  await act(async () => {
    defined(button).click();
  });
}

describe("Description", () => {
  it("shows the saved caption read-only, hashtags included", async () => {
    const { container, root } = mount();
    await render(root, photo("a", "Sunset at the #beach"));

    // As text, without loading the editor.
    expect(container.querySelector("textarea")).toBeNull();
    expect(shownCaption(container)).toBe("Sunset at the #beach");
    expect(container.querySelector(`span.${defined(hashtagClasses.hashtag)}`)?.textContent).toBe("#beach");

    await clickLabelled(container, "Edit caption");
    expect(editorElement(container).value).toBe("Sunset at the #beach");
    expect(container.querySelector(`mark.${defined(captionInputClasses.hashtag)}`)?.textContent).toBe("#beach");
  });

  it("offers the owner a quiet Add a caption that opens the editor, and tells others there is none", async () => {
    const { container, root } = mount();
    await render(root, photo("a", ""));

    const add = defined(
      [...container.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent === "Add a caption")
    );
    await act(async () => add.click());
    expect(container.querySelector('[aria-label="Save"]')).not.toBeNull();

    await render(root, photo("b", ""), true);
    expect(container.textContent).toContain("No caption");
  });

  it("says while editing whether the caption reaches the file (#2281)", async () => {
    const { container, root } = mount();
    await render(root, photo("a", "Saved text"));
    expect(container.querySelector("[data-write-back-hint]")).toBeNull();

    await clickLabelled(container, "Edit caption");
    expect(container.querySelector("[data-write-back-hint]")?.getAttribute("data-write-back-hint")).toBe("caption");
  });

  it("is read-only again after Cancel, showing the saved caption", async () => {
    const { container, root } = mount();
    await render(root, photo("a", "Saved text"));

    await clickLabelled(container, "Edit caption");
    expect(editorElement(container).readOnly).toBe(false);
    await type(container, " and a draft");
    expect(editorElement(container).value).toBe("Saved text and a draft");

    await clickLabelled(container, "Cancel");
    expect(container.querySelector("textarea")).toBeNull();
    expect(shownCaption(container)).toBe("Saved text");
    expect(saveCaption).not.toHaveBeenCalled();
  });

  it("keeps the draft when a refetch brings a generated suggestion", async () => {
    const { container, root } = mount();
    await render(root, photo("a", "Saved text"));
    await clickLabelled(container, "Edit caption");
    await type(container, " and a draft");

    await render(root, photo("a", "Saved text", { im2txt: "A beach" }));
    expect(editorElement(container).value).toBe("Saved text and a draft");
    expect(container.textContent).toContain("A beach");
  });

  it("keeps a typed draft when the saved caption changes elsewhere, and says so", async () => {
    const { container, root } = mount();
    await render(root, photo("a", "Old"));
    await clickLabelled(container, "Edit caption");
    await type(container, " and mine");

    await render(root, photo("a", "Theirs"));

    expect(editorElement(container).value).toBe("Old and mine");
    expect(container.textContent).toContain(i18n.t("lightbox.sidebar.captionChangedElsewhere"));

    const useTheirs = defined(
      Array.from(container.querySelectorAll("button")).find(
        button => button.textContent === i18n.t("lightbox.sidebar.useSavedCaption")
      )
    );
    await act(async () => useTheirs.click());
    expect(editorElement(container).value).toBe("Theirs");
    expect(container.textContent).not.toContain(i18n.t("lightbox.sidebar.captionChangedElsewhere"));
  });

  it("follows a caption changed elsewhere while the open editor holds no edit", async () => {
    const { container, root } = mount();
    await render(root, photo("a", "Old"));
    await clickLabelled(container, "Edit caption");

    await render(root, photo("a", "Theirs"));

    expect(editorElement(container).value).toBe("Theirs");
    expect(container.textContent).not.toContain(i18n.t("lightbox.sidebar.captionChangedElsewhere"));
  });

  it("saves the draft, and writes nothing when the caption is unchanged", async () => {
    const { container, root } = mount();
    await render(root, photo("a", "Saved text"));

    // Save sits where the pencil was: a double-click on it must stay harmless.
    await clickLabelled(container, "Edit caption");
    await clickLabelled(container, "Save");
    expect(saveCaption).not.toHaveBeenCalled();
    expect(container.querySelector("textarea")).toBeNull();

    await clickLabelled(container, "Edit caption");
    await type(container, " and a draft");
    await clickLabelled(container, "Save");
    expect(saveCaption).toHaveBeenCalledWith({ id: "a", caption: "Saved text and a draft" }, expect.anything());
  });

  it("does not carry an open editor over to the next photo", async () => {
    const { container, root } = mount();
    await render(root, photo("a", "Photo A"));
    await clickLabelled(container, "Edit caption");

    await render(root, photo("b", "Photo B"));
    expect(container.querySelector("textarea")).toBeNull();
    expect(shownCaption(container)).toBe("Photo B");
    expect(container.querySelector('button[aria-label="Save"]')).toBeNull();
  });

  it("searches for a thing, encoded, and leaves a public page's tags as labels", async () => {
    // No site settings in the test: the default tagging model's key.
    const tagged = photo("a", "", { openclip_vitb32: { tags: ["rock & roll"] } });
    const { container, root } = mount();
    await render(root, tagged);
    const badge = () => defined([...container.querySelectorAll<HTMLElement>(".mantine-Badge-root")].at(-1));
    // The owner gets the hashtag albums for the editor's suggestions.
    expect(fetchThingsAlbums).toHaveBeenLastCalledWith(false);
    // A button, so keyboard and screen-reader users can start the search too.
    expect(badge().tagName).toBe("BUTTON");

    await act(async () => badge().click());
    expect(navigate).toHaveBeenCalledWith({ to: "/search/rock%20%26%20roll" });

    // Search needs a login, which a public page's visitor has not got.
    navigate.mockReset();
    await render(root, tagged, true);
    expect(badge().tagName).not.toBe("BUTTON");
    await act(async () => badge().click());
    expect(navigate).not.toHaveBeenCalled();
    // Nor may they list the owner's hashtag albums: the query is skipped.
    expect(fetchThingsAlbums).toHaveBeenLastCalledWith(true);
  });

  it("shows a card's heading in place of its own, and Things as a label under it", async () => {
    const { container, root } = mount();
    await render(
      root,
      { image_hash: "a", captions_json: { user_caption: "", openclip_vitb32: { tags: ["beach"] } } },
      false,
      { heading: <h2>Caption card</h2> }
    );

    expect(container.querySelector("h2")?.textContent).toBe("Caption card");
    expect(container.querySelector("h4")).toBeNull();
    expect(container.textContent).toContain("beach");
    expect(container.querySelector('button[aria-label="Edit caption"]')).not.toBeNull();
  });

  it("opens the editor at once when asked to, but never for a public page", async () => {
    const { container, root } = mount();
    await render(root, photo("a", ""), false, { startEditing: true });
    expect(editorElement(container).readOnly).toBe(false);

    const shared = mount();
    await render(shared.root, photo("b", ""), true, { startEditing: true });
    expect(shared.container.textContent).toContain("No caption");
    expect(shared.container.querySelector('button[aria-label="Save"]')).toBeNull();
  });
});

describe("Description's unsaved draft (#2284)", () => {
  it("is unsaved once the text differs from the saved caption, not when the editor is only open", async () => {
    const drafts = createUnsavedDrafts();
    const { container, root } = mount();
    await render(root, photo("a", "Sunset at the #beach"), false, {}, drafts);

    await clickLabelled(container, "Edit caption");
    expect(drafts.dirtyFields()).toEqual([]);
    expect(container.textContent).not.toContain("Unsaved");

    await type(container, " today");
    expect(drafts.dirtyFields()).toEqual(["caption"]);
    expect(container.textContent).toContain("Unsaved");

    await clickLabelled(container, "Cancel");
    expect(drafts.dirtyFields()).toEqual([]);
    expect(container.textContent).not.toContain("Unsaved");
  });

  it("is saved, so no longer unsaved, once the server took it", async () => {
    const drafts = createUnsavedDrafts();
    const { container, root } = mount();
    await render(root, photo("a", "Saved text"), false, {}, drafts);
    await clickLabelled(container, "Edit caption");
    await type(container, " and a draft");

    await clickLabelled(container, "Save");
    // Not before: leaving now would lose the caption if the save fails.
    expect(drafts.dirtyFields()).toEqual(["caption"]);
    await settleSave("saved");
    expect(drafts.dirtyFields()).toEqual([]);
    expect(container.querySelector("textarea")).toBeNull();
    // The saved text, before the refetch brings it back from the server.
    expect(shownCaption(container)).toBe("Saved text and a draft");
  });

  it("stays open and unsaved with the draft when the save fails", async () => {
    const drafts = createUnsavedDrafts();
    const { container, root } = mount();
    await render(root, photo("a", "Saved text"), false, {}, drafts);
    await clickLabelled(container, "Edit caption");
    await type(container, " and a draft");

    await clickLabelled(container, "Save");
    await settleSave("failed");

    expect(editorElement(container).readOnly).toBe(false);
    expect(editorElement(container).value).toBe("Saved text and a draft");
    expect(drafts.dirtyFields()).toEqual(["caption"]);
    expect(container.querySelector('button[aria-label="Save"]')).not.toBeNull();
  });

  it("withdraws the draft when the next photo replaces the editor", async () => {
    const drafts = createUnsavedDrafts();
    const { container, root } = mount();
    await render(root, photo("a", "Photo A"), false, {}, drafts);
    await clickLabelled(container, "Edit caption");
    await type(container, " edited");
    expect(drafts.dirtyFields()).toEqual(["caption"]);

    await render(root, photo("b", "Photo B"), false, {}, drafts);
    expect(drafts.dirtyFields()).toEqual([]);
  });
});
