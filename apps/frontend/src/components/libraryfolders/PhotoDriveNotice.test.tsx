import { serverKeys, userKeys, type PhotoDrive } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { setUpMantineDom } from "../modals/confirmModal.test-utils";
import { testUser } from "../whatsnew/whatsNewFixture.test-utils";
import { PhotoDriveNotice } from "./PhotoDriveNotice";

const stubs = vi.hoisted(() => ({
  admin: true,
  get: vi.fn<(endpoint: string) => Promise<unknown>>(),
  post: vi.fn<(endpoint: string, data?: unknown) => Promise<unknown>>(),
  delete: vi.fn<(endpoint: string) => Promise<unknown>>(),
}));

vi.mock("../../api_client/api", () => ({ apiClient: { get: stubs.get, post: stubs.post, delete: stubs.delete } }));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: testUser({ is_superuser: stubs.admin }) }),
}));
vi.mock("../setup/PhotoFolderModal", () => ({
  PhotoFolderModal: ({ opened }: { opened: boolean }) => (opened ? <div role="dialog">folders</div> : null),
}));

const quiet: PhotoDrive = { watching: true, switched_to: "", offers: [] };
const offer = (name: string, copy = false, missing = 0) => ({
  path: `${name}\\`,
  name,
  another_drive: copy,
  photos_not_there: missing,
});

let root: Root;
let queryClient: QueryClient;

async function settle() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  }
}

async function render(drive: PhotoDrive) {
  stubs.get.mockResolvedValue(drive);
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <MantineProvider env="test">
          <PhotoDriveNotice />
        </MantineProvider>
      </QueryClientProvider>
    );
  });
  await settle();
}

const notice = () => document.querySelector<HTMLElement>("section");
const buttons = () => [...document.querySelectorAll<HTMLElement>("section button")];

async function click(name: string) {
  const button = buttons().find(item => item.textContent === name || item.getAttribute("aria-label") === name);
  await act(async () => defined(button, name).click());
  await settle();
}

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
  await import("./PhotoDriveCard");
});

beforeEach(() => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  stubs.admin = true;
  stubs.get.mockReset();
  stubs.post.mockReset();
  stubs.delete.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
});

describe("PhotoDriveNotice", () => {
  it("says nothing while the drive is where it was", async () => {
    await render(quiet);
    expect(notice()).toBeNull();
  });

  it("does not ask the server for someone who is not an admin", async () => {
    stubs.admin = false;
    await render({ ...quiet, switched_to: "F:" });
    expect(stubs.get).not.toHaveBeenCalled();
    expect(notice()).toBeNull();
  });

  it("says that it switched, and leaves a way back", async () => {
    await render({ ...quiet, switched_to: "F:" });
    expect(notice()?.textContent).toContain("Your photo drive is now F:LibrePhotos switched to it.");

    await click("Change folder");
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();

    stubs.delete.mockResolvedValue(quiet);
    await click("Close");
    expect(stubs.delete).toHaveBeenCalledWith("/photo-drive/");
    expect(notice()).toBeNull();
  });

  it("offers the drive with the photos with one button, and reads the folders again after it", async () => {
    queryClient.setQueryData(userKeys.selfDetail("7"), { scan_directory: "E:\\Fotos" });
    await render({ ...quiet, offers: [offer("F:")] });
    expect(notice()?.textContent).toContain("Your photos are now on F:");

    const switched = { ...quiet, switched_to: "F:" };
    stubs.post.mockResolvedValue(switched);
    stubs.get.mockResolvedValue(switched);
    await click("Use this folder");

    expect(stubs.post).toHaveBeenCalledWith("/photo-drive/", { path: "F:\\" });
    expect(notice()?.textContent).toContain("Your photo drive is now F:");
    expect(queryClient.getQueryState(userKeys.selfDetail("7"))?.isInvalidated).toBe(true);
  });

  it("says that a copy is on another drive", async () => {
    await render({ ...quiet, offers: [offer("G:", true)] });
    expect(notice()?.textContent).toContain("Your photos are also on G:");
    expect(notice()?.textContent).toContain("G: is another drive with a copy of your photos.");
  });

  it("says how many photos are not on a copy", async () => {
    await render({ ...quiet, offers: [offer("G:", true, 1204)] });
    expect(notice()?.textContent).toContain("Some of your photos are also on G:");
    expect(notice()?.textContent).toContain("but 1,204 photos are not there.");
    expect(notice()?.textContent).not.toContain("Your albums, people and ratings stay.");
  });

  it("says it on the button next to another drive", async () => {
    await render({ ...quiet, offers: [offer("F:"), offer("G:", true, 1)] });
    expect(buttons().map(button => button.textContent)).toContain("Use the copy on G: without 1 photo");
  });

  it("lets the user choose between several drives", async () => {
    await render({ ...quiet, offers: [offer("F:"), offer("G:", true)] });
    expect(notice()?.textContent).toContain("Your photos are on more than one drive");
    expect(buttons().map(button => button.textContent)).toEqual(
      expect.arrayContaining(["Use F:", "Use the copy on G:"])
    );
  });

  it("asks again only while the program looks for the drive", async () => {
    await render({ ...quiet, watching: false });
    const query = queryClient.getQueryCache().find({ queryKey: serverKeys.photoDrive() });
    expect(query?.state.data).toEqual({ ...quiet, watching: false });
    expect(stubs.get).toHaveBeenCalledTimes(1);
  });
});
