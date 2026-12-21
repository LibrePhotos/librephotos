/**
 * #2035: New folder in the scan directory picker makes a folder inside the chosen one, puts it in
 * the tree and chooses it, so an admin can give a user a fresh library without a shell on the host.
 */
import type { CreatedFolder, DirTree } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api_client/apiError";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { DirectoryPicker, newFolderParent } from "./DirectoryPicker";
import { fakeFolders } from "./fakeFolders.test-utils";

type CreateCallbacks = { onSuccess?: (folder: CreatedFolder) => void; onError?: (error: unknown) => void };

const stubs = vi.hoisted(() => ({
  create: vi.fn<(folder: { parent: string; name: string }, callbacks?: CreateCallbacks) => void>(),
  get: vi.fn<(endpoint: string) => Promise<unknown>>(),
}));

vi.mock("../../api_client/api", async () => ({
  ...(await import("../../api_client/apiError")),
  apiClient: { get: stubs.get },
}));
vi.mock("../../api_client/folders/hooks/useCreateFolderMutation", () => ({
  useCreateFolderMutation: () => ({ mutate: stubs.create, isPending: false }),
}));

const folder = (absolute_path: string, children: DirTree[] = []): DirTree => ({
  title: absolute_path.split("/").pop() ?? "",
  absolute_path,
  children,
});

let root: Root;
let container: HTMLDivElement;
let server: ReturnType<typeof fakeFolders>;
const changes: string[] = [];
const validity: boolean[] = [];

function Harness({ initial, saved }: Readonly<{ initial: string; saved: string | undefined }>) {
  const [value, setValue] = useState(initial);
  return (
    <DirectoryPicker
      value={value}
      savedValue={saved}
      onValidityChange={valid => validity.push(valid)}
      onChange={next => {
        changes.push(next);
        setValue(next);
      }}
    />
  );
}

const settle = async (ms = 0) => {
  await act(() => vi.advanceTimersByTimeAsync(ms));
  await act(() => vi.advanceTimersByTimeAsync(1));
};

const render = async (initial = "/data/photos", saved?: string) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <MantineProvider env="test">
          <Harness initial={initial} saved={saved} />
        </MantineProvider>
      </QueryClientProvider>
    );
  });
  await settle();
};

const rows = () =>
  [...container.querySelectorAll<HTMLElement>('[role="treeitem"]')].map(
    item => item.querySelector("[data-value]")?.textContent
  );
const row = (path: string) =>
  defined([...container.querySelectorAll<HTMLElement>("li > [data-value]")].find(item => item.dataset.value === path));
const chosen = () => container.querySelector<HTMLElement>("li[data-selected]")?.dataset.value;
const clickRow = async (path: string) => {
  await act(async () => row(path).click());
  await settle();
};
const asked = () => stubs.get.mock.calls.map(([endpoint]) => decodeURIComponent(endpoint));

const button = (label: string) =>
  [...container.querySelectorAll("button")].find(candidate => candidate.textContent === label);
const nameInput = () => container.querySelector<HTMLInputElement>('input[aria-label="Folder name"]');
const pathInput = () => container.querySelector<HTMLInputElement>('input[name="scan_directory"]');

const type = async (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const press = async (input: HTMLElement, key: string) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  await act(async () => {
    input.dispatchEvent(event);
  });
  return event;
};
const openRow = async () => {
  await act(async () => button("New folder")?.click());
  const input = nameInput();
  if (!input) throw new Error("no folder name input");
  return input;
};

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

beforeEach(() => {
  vi.useFakeTimers();
  stubs.create.mockReset();
  stubs.get.mockReset();
  server = fakeFolders([{ path: "/data", title: "data", kind: "folder" }]);
  server.add("/data/photos/niaz", "/data/family/2019");
  stubs.get.mockImplementation(endpoint => server.get(endpoint));
  changes.length = 0;
  validity.length = 0;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe("newFolderParent", () => {
  const tree = [folder("/data")];
  it("is the chosen folder, or the top of the tree while none is typed", () => {
    expect(newFolderParent("/data/photos", true, tree)).toBe("/data/photos");
    expect(newFolderParent("", true, tree)).toBe("/data");
  });

  it("is nothing for a path that is not a folder, or before the tree loaded", () => {
    expect(newFolderParent("/data/nope", false, tree)).toBeNull();
    expect(newFolderParent("", true, [])).toBeNull();
  });

  it("is nothing while none is typed and there are several places to start at", () => {
    expect(newFolderParent("", true, [...tree, folder("/media/usb")])).toBeNull();
  });
});

describe("DirectoryPicker New folder (#2035)", () => {
  it("makes the folder in the chosen one on Enter and chooses it", async () => {
    await render();
    const input = await openRow();
    expect(container.textContent).toContain("In /data/photos");
    await type(input, "sam");

    const enter = await press(input, "Enter");

    // Enter makes the folder; it does not submit the user dialog around the picker.
    expect(enter.defaultPrevented).toBe(true);
    expect(stubs.create).toHaveBeenCalledWith({ parent: "/data/photos", name: "sam" }, expect.anything());
    const parent = folder("/data/photos", [folder("/data/photos/niaz"), folder("/data/photos/sam")]);
    await act(async () => stubs.create.mock.calls[0]?.[1]?.onSuccess?.({ absolute_path: "/data/photos/sam", parent }));

    expect(changes).toEqual(["/data/photos/sam"]);
    expect(pathInput()?.value).toBe("/data/photos/sam");
    expect(nameInput()).toBeNull();
  });

  it("refuses a name with a separator before asking the server", async () => {
    await render();
    const input = await openRow();
    await type(input, "../escape");

    await press(input, "Enter");

    expect(stubs.create).not.toHaveBeenCalled();
    expect(container.textContent).toContain("A folder name cannot contain");
  });

  it("shows why the server refused the folder", async () => {
    await render();
    const input = await openRow();
    await type(input, "CON");
    await press(input, "Enter");

    await act(async () =>
      stubs.create.mock.calls[0]?.[1]?.onError?.(
        new ApiError("refused", 400, "That is a name Windows keeps for a device.")
      )
    );

    expect(container.textContent).toContain("That is a name Windows keeps for a device.");
    expect(changes).toEqual([]);
  });

  it("closes the row on Escape, not the dialog around it, without making anything", async () => {
    await render();
    const input = await openRow();
    // Mantine's modals leave an Escape from such an element alone: the user dialog stays open.
    expect(input.getAttribute("data-mantine-stop-propagation")).toBe("true");

    await press(input, "Escape");

    expect(nameInput()).toBeNull();
    expect(stubs.create).not.toHaveBeenCalled();
  });

  it("makes the folder in the data root while no folder is typed", async () => {
    await render("");
    const input = await openRow();
    await type(input, "new");
    await press(input, "Enter");

    expect(stubs.create).toHaveBeenCalledWith({ parent: "/data", name: "new" }, expect.anything());
  });

  it("says why New folder waits while the typed path is not a folder", async () => {
    await render("/data/nope");

    const newFolder = button("New folder");
    expect(newFolder?.getAttribute("aria-disabled")).toBe("true");
    await act(async () => newFolder?.click());
    expect(nameInput()).toBeNull();
  });
});

describe("DirectoryPicker with a saved folder", () => {
  it("opens the tree down to it and lets every other folder be chosen", async () => {
    await render("/data/photos/niaz", "/data/photos/niaz");

    expect(rows()).toEqual(["data", "family", "photos", "niaz"]);
    expect(chosen()).toBe("/data/photos/niaz");

    await clickRow("/data/family");

    expect(changes).toEqual(["/data/family"]);
    expect(chosen()).toBe("/data/family");
    expect(rows()).toEqual(["data", "family", "2019", "photos", "niaz"]);
  });

  it("chooses the folder the keyboard is on with Enter", async () => {
    await render("/data/photos");
    const family = defined(row("/data/family").closest<HTMLElement>('[role="treeitem"]'));

    const event = await press(family, "Enter");
    await settle();

    expect(event.defaultPrevented).toBe(true);
    expect(changes).toEqual(["/data/family"]);
    expect(chosen()).toBe("/data/family");
  });

  it("closes a chosen folder on the second click without losing the choice", async () => {
    await render("/data/photos");
    expect(rows()).toContain("niaz");

    await clickRow("/data/photos");

    expect(rows()).not.toContain("niaz");
    expect(pathInput()?.value).toBe("/data/photos");
  });

  it("says so when it is gone, keeps it saveable and offers the other folders", async () => {
    await render("/data/gone", "/data/gone");

    expect(container.textContent).toContain("This folder does not exist.");
    expect(validity.at(-1)).toBe(true);
    expect(rows()).toEqual(["data"]);

    await clickRow("/data");
    await clickRow("/data/family");

    expect(container.textContent).not.toContain("This folder does not exist.");
    expect(pathInput()?.value).toBe("/data/family");
  });
});

const PICTURES = String.raw`C:\Users\heinz\Pictures`;
const DESKTOP = String.raw`C:\Users\heinz\Desktop`;
const HOME = String.raw`C:\Users\heinz`;
const DRIVE = "E:\\";
const SYSTEM_DRIVE = "C:\\";
const PHOTOS_ON_SYSTEM_DRIVE = String.raw`C:\photos`;
const FOTOS = String.raw`E:\Fotos`;

describe("DirectoryPicker on a computer with drives", () => {
  beforeEach(() => {
    server = fakeFolders(
      [
        { path: PICTURES, title: "Pictures", kind: "pictures" },
        { path: DRIVE, title: "Fotos (E:)", kind: "drive" },
        { path: DESKTOP, title: "Desktop", kind: "desktop" },
        { path: HOME, title: "heinz", kind: "home" },
      ],
      "\\"
    );
    server.add(String.raw`E:\Fotos\1998`, String.raw`E:\Backup`, String.raw`C:\Users\heinz\Music`);
  });

  it("names the places and asks for none of them until it is opened", async () => {
    await render("");

    expect(rows()).toEqual(["Pictures", "Fotos (E:)", "Desktop", "Other folders of heinz"]);
    expect(container.textContent).toContain("Are your photos on an external drive?");
    expect(asked()).toEqual(["/dirtree/?path="]);

    await clickRow(DRIVE);

    expect(rows()).toEqual(["Pictures", "Fotos (E:)", "Backup", "Fotos", "Desktop", "Other folders of heinz"]);
    expect(asked().some(endpoint => endpoint.includes("heinz"))).toBe(false);
  });

  it("only opens the home folder when it is clicked", async () => {
    await render("");

    await clickRow(HOME);

    expect(changes).toEqual([]);
    expect(rows()).toContain("Music");
  });

  it("only opens the home folder with Enter too", async () => {
    await render("");

    await press(defined(row(HOME).closest<HTMLElement>('[role="treeitem"]')), "Enter");
    await settle();

    expect(changes).toEqual([]);
    expect(rows()).toContain("Music");
  });

  it("names a drive without a name by its letter", async () => {
    server.tops = [{ path: DRIVE, title: "E:", kind: "drive" }];
    await render("");

    expect(rows()).toEqual(["Drive E:"]);
  });

  it("opens the system drive when it is clicked, and chooses a folder on it", async () => {
    server.tops = [...server.tops, { path: SYSTEM_DRIVE, title: "Windows (C:)", kind: "system_drive" }];
    server.add(PHOTOS_ON_SYSTEM_DRIVE);
    await render("");

    await clickRow(SYSTEM_DRIVE);

    expect(changes).toEqual([]);
    expect(rows().slice(-3)).toEqual(["Windows (C:)", "Users", "photos"]);

    await clickRow(PHOTOS_ON_SYSTEM_DRIVE);

    expect(changes).toEqual([PHOTOS_ON_SYSTEM_DRIVE]);
    expect(chosen()).toBe(PHOTOS_ON_SYSTEM_DRIVE);
    expect(validity.at(-1)).toBe(true);
  });

  it("names a system drive without a name by its letter", async () => {
    server.tops = [{ path: SYSTEM_DRIVE, title: "C:", kind: "system_drive" }];
    await render("");

    expect(rows()).toEqual(["Drive C:"]);
  });

  it("shows a drive that is plugged in while the dialog is open", async () => {
    const drive = defined(server.tops[1]);
    server.tops = server.tops.filter(top => top !== drive);
    await render(FOTOS, FOTOS);
    expect(container.textContent).toContain("The drive with this folder is not connected.");

    server.tops = [defined(server.tops[0]), drive];
    await settle(4000);

    expect(container.textContent).not.toContain("is not connected");
    expect(chosen()).toBe(FOTOS);
  });

  it("says so when the drive with the chosen folder is unplugged", async () => {
    await render(FOTOS);
    expect(chosen()).toBe(FOTOS);

    server.tops = server.tops.filter(top => top.kind !== "drive");
    await settle(4000);

    expect(container.textContent).toContain("The drive with this folder is not connected.");
    expect(validity.at(-1)).toBe(false);
    expect(rows()).not.toContain("Fotos");
  });

  it.each([
    ["folder_blocked_by_macos", "System Settings > Privacy & Security > Files and Folders"],
    ["folder_unreadable", "LibrePhotos may not read this folder."],
    ["not_a_folder", "This is a file, not a folder."],
    ["folder_not_allowed", "LibrePhotos cannot use this folder."],
  ])("tells why it cannot use a folder: %s", async (code, text) => {
    server.problems[DESKTOP] = code;
    await render("");

    await clickRow(DESKTOP);

    expect(container.textContent).toContain(text);
    expect(validity.at(-1)).toBe(false);

    delete server.problems[DESKTOP];
    await settle(4000);

    expect(container.textContent).not.toContain(text);
    expect(validity.at(-1)).toBe(true);
  });

  it("waits for a pause in typing before it asks about the folder", async () => {
    await render("");
    const input = defined(pathInput());

    await type(input, "E:\\Fo");
    await type(input, "e:/fotos");
    expect(asked()).toEqual(["/dirtree/?path="]);
    await settle(400);

    expect(asked()).toContain("/dirtree/?path=e:/fotos");
    expect(asked()).not.toContain("/dirtree/?path=E:\\Fo");
    expect(chosen()).toBe(FOTOS);
  });
});
