/**
 * The owner's download items for an edited photo in the lightbox's ⋮: the edited JPEG and the
 * original saved under their own names once the rendition is ready, the edited one waiting with its
 * reason while the server makes it, and nothing extra for a photo without an edit.
 */
import type { Photo } from "@librephotos/api-client";
import { MantineProvider, Menu } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api_client/apiError";
import "../../i18n";
import { notification } from "../../service/notifications";
import { DownloadItems } from "./DownloadItems";
import { EditedDownloadItems } from "./EditedDownloadItems";
import { makePhoto } from "./photoFixture.test-utils";

const save = vi.hoisted(() => vi.fn<(url: string, name: string) => Promise<void>>(() => Promise.resolve()));
vi.mock("../../api_client/media/saveMedia", () => ({ saveMediaFile: save, saveLargeMediaFile: save }));

beforeAll(() => {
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
});

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const unmount of mounted.splice(0)) await unmount();
  save.mockClear();
});

async function renderItems(photo: Partial<Photo>, Items: typeof EditedDownloadItems = EditedDownloadItems) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider env="test">
        <Menu opened withinPortal={false}>
          <Menu.Target>
            <button type="button">menu</button>
          </Menu.Target>
          <Menu.Dropdown>
            <Items photo={makePhoto({ image_hash: "h1", image_path: ["/photos/niaz.jpg"], ...photo })} />
          </Menu.Dropdown>
        </Menu>
      </MantineProvider>
    );
  });
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  const item = (text: string) =>
    [...container.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(element => element.textContent === text);
  return { container, item };
}

// An open Mantine Menu (its floating position and focus handling) costs seconds in jsdom on a busy machine.
describe("EditedDownloadItems", { timeout: 15000 }, () => {
  it("saves the edited and the original file of a ready edit, each under its name", async () => {
    const { item } = await renderItems({ edit: { version: 3, rendition: "ready", width: 4, height: 3 } });
    await act(async () => item("Download edited")?.click());
    expect(save.mock.lastCall?.[0]).toMatch(/\/media\/photos\/h1\?v=3$/);
    expect(save.mock.lastCall?.[1]).toBe("niaz-edited.jpg");
    await act(async () => item("Download original")?.click());
    expect(save.mock.lastCall?.[0]).toMatch(/\/media\/photos\/h1\?original=1$/);
    expect(save.mock.lastCall?.[1]).toBe("niaz.jpg");
  });

  it("holds the edited download back with its reason while the rendition is pending", async () => {
    const { item, container } = await renderItems({ edit: { version: 3, rendition: "pending", width: 4, height: 3 } });
    const edited = item("Download edited");
    expect(edited?.getAttribute("aria-disabled")).toBe("true");
    await act(async () => edited?.click());
    expect(save).not.toHaveBeenCalled();
    const reason = container.ownerDocument.getElementById(edited?.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toContain("still being prepared");
    expect(item("Download original")).toBeDefined();
  });

  it("saves the trimmed cut of a video as a video named after it", async () => {
    const { item } = await renderItems({
      video: true,
      image_path: ["/photos/beach.MOV"],
      trim: { start: 1, end: 4, exact: false },
      edit: { version: 5, rendition: "ready", width: 1920, height: 1080 },
    });
    await act(async () => item("Download trimmed")?.click());
    expect(save.mock.lastCall?.[0]).toMatch(/\/media\/photos\/h1\?v=5$/);
    expect(save.mock.lastCall?.[1]).toBe("beach-trimmed.mov");
  });

  it("says the trimmed video is still being made", async () => {
    const { item, container } = await renderItems({
      video: true,
      trim: { start: 1, end: 4, exact: true },
      edit: { version: 5, rendition: "pending", width: 1920, height: 1080 },
    });
    const trimmed = item("Download trimmed");
    expect(trimmed?.getAttribute("aria-disabled")).toBe("true");
    const reason = container.ownerDocument.getElementById(trimmed?.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("The trimmed video is still being made");
  });

  it("adds nothing for a photo without an edit, which downloads as before", async () => {
    const { container } = await renderItems({ edit: null });
    expect(container.querySelectorAll('[role="menuitem"]')).toHaveLength(0);
  });
});

describe("DownloadItems", { timeout: 15000 }, () => {
  it("saves the photo's own file under its own name", async () => {
    const { container, item } = await renderItems({ edit: null }, DownloadItems);
    expect(container.querySelectorAll('[role="menuitem"]')).toHaveLength(1);
    await act(async () => item("Download")?.click());
    expect(save.mock.lastCall?.slice(0, 2)).toEqual([
      expect.stringMatching(/\/media\/photos\/h1\?original=1$/),
      "niaz.jpg",
    ]);
  });

  it("offers the edited picture and the original of an edited photo", async () => {
    const { item } = await renderItems(
      { edit: { version: 3, rendition: "ready", width: 4, height: 3 } },
      DownloadItems
    );
    expect(item("Download")).toBeUndefined();
    expect(item("Download edited")).toBeDefined();
    expect(item("Download original")).toBeDefined();
  });

  it("says when the file could not be found, and that another failure is one", async () => {
    const notFound = vi.spyOn(notification, "downloadNotFound").mockImplementation(() => {});
    const failed = vi.spyOn(notification, "downloadFailed").mockImplementation(() => {});
    const { item } = await renderItems({ edit: null }, DownloadItems);

    save.mockRejectedValueOnce(new ApiError("gone", 404, null, "/media/photos/h1"));
    await act(async () => item("Download")?.click());
    expect(notFound).toHaveBeenCalledWith(1);
    expect(failed).not.toHaveBeenCalled();

    save.mockRejectedValueOnce(new ApiError("broken", 500, null, "/media/photos/h1"));
    await act(async () => item("Download")?.click());
    expect(notFound).toHaveBeenCalledOnce();
    expect(failed).toHaveBeenCalledOnce();
  });
});
