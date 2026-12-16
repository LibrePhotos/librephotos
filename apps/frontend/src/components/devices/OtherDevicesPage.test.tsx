import type { Installation, OtherDevices, OtherDevicesRequest } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api_client/api";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import type { UploadAvailability } from "../upload/useCanUpload";
import { OtherDevicesPage } from "./OtherDevicesPage";

const CLOSED: OtherDevices = { state: "this_computer", can_change: true, address: null, needs_password: true };
const OPEN: OtherDevices = {
  state: "home_network",
  can_change: true,
  address: "http://192.168.1.20:8000",
  needs_password: false,
};

const stubs = vi.hoisted(() => ({
  installation: "windows_installed" as Installation,
  devices: undefined as OtherDevices | undefined,
  isAdmin: true,
  save: vi.fn<(request: OtherDevicesRequest) => void>(),
  saved: {} as { data?: OtherDevices; variables?: OtherDevicesRequest; isPending?: boolean; error?: Error },
  asks: false,
  upload: "ready" as UploadAvailability,
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => {},
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock("../../api_client/auth", () => ({
  useInstallationQuery: () => ({ data: stubs.installation }),
  useOwnComputerQuery: () => ({ data: { here: true, entry: "window", asks: stubs.asks } }),
  useOtherDevicesQuery: () => ({ data: stubs.devices, isPending: stubs.devices === undefined, isError: false }),
  useSaveOtherDevicesMutation: () => ({ mutate: stubs.save, isPending: false, ...stubs.saved }),
}));
vi.mock("../../api_client/user/hooks", () => ({
  useCurrentUserSelfDetailsQuery: () => ({
    data: { id: 1, username: "heinz", first_name: "Heinz", last_name: "Müller", is_superuser: stubs.isAdmin },
    isPending: false,
  }),
}));
vi.mock("../upload/useCanUpload", () => ({ useCanUpload: () => stubs.upload }));
vi.mock("../PageHeader", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));

let root: ReturnType<typeof createRoot> | undefined;
let container: HTMLDivElement;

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
  stubs.installation = "windows_installed";
  stubs.devices = CLOSED;
  stubs.isAdmin = true;
  stubs.save.mockReset();
  stubs.saved = {};
  stubs.asks = false;
  stubs.upload = "ready";
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

async function render(devices: OtherDevices) {
  stubs.devices = devices;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <MantineProvider env="test">
        <OtherDevicesPage />
      </MantineProvider>
    )
  );
}

const shows = (text: string) => expect(container.textContent).toContain(text);
const showsNot = (text: string) => expect(container.textContent).not.toContain(text);
const press = (label: string) =>
  act(async () => defined([...container.querySelectorAll("button")].find(each => each.textContent === label)).click());

async function choosePassword(value: string) {
  await act(async () => {
    const input = defined(container.querySelector<HTMLInputElement>('input[name="password"]'));
    defined(defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")).set).call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    defined(container.querySelector("form")).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

describe("only this computer", () => {
  it("says what changes and needs a password first", async () => {
    await render(CLOSED);
    shows("For now, LibrePhotos only opens on this computer.");
    shows("Your photos, albums and names all stay.");
    await choosePassword("ab");
    expect(stubs.save).not.toHaveBeenCalled();
    await choosePassword("strandhund");

    expect(stubs.save).toHaveBeenCalledExactlyOnceWith({ allow: true, password: "strandhund" });
  });

  it("asks for no second password", async () => {
    await render({ ...CLOSED, needs_password: false });
    expect(container.querySelector("input")).toBeNull();
    await act(async () => {
      defined(container.querySelector("form")).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(stubs.save).toHaveBeenCalledExactlyOnceWith({ allow: true });
  });

  it("says when the address did not open, and that the password is saved", async () => {
    stubs.saved = { data: { ...CLOSED, needs_password: false }, variables: { allow: true, password: "strandhund" } };
    await render({ ...CLOSED, needs_password: false });

    shows("Other devices cannot connect.");
    shows("Your password is saved.");
  });

  it("says who asks meanwhile, only where the computer asks each time", async () => {
    stubs.saved = { isPending: true };
    await render(CLOSED);
    showsNot("Windows asks if it is you.");
    act(() => root?.unmount());
    stubs.asks = true;
    await render(CLOSED);
    shows("Windows asks if it is you. Confirm in its window.");
  });

  it("names the command when the computer can no longer ask", async () => {
    stubs.asks = true;
    stubs.saved = { error: new ApiError("refused", 409, null, "/", { errors: [{ code: "cannot_ask" }] }) };
    await render(CLOSED);
    shows("Windows could not check that it is you");
    shows("Use the command librephotos.exe manage changepassword instead. Show how");
  });

  it("names what the Mac asks", async () => {
    stubs.installation = "macos";
    await render(CLOSED);

    shows("Your Mac may ask about incoming connections next.");
    showsNot("Windows");
  });

  it("promises no question on Linux", async () => {
    stubs.installation = "linux";
    await render(CLOSED);

    showsNot("may ask");
  });
});

describe("other devices too", () => {
  it("shows the address, its code and the name, and the way back", async () => {
    await render(OPEN);
    shows("http://192.168.1.20:8000");
    expect(container.querySelector('svg[aria-label="QR code with the address of LibrePhotos"]')).not.toBeNull();
    shows("Your name is Heinz Müller. Typing heinz works too. You also need your password.");
    shows("Choose Private network.");
    shows("Click this before you take the computer to another network.");
    await press("Only this computer again");

    expect(stubs.save).toHaveBeenCalledExactlyOnceWith({ allow: false });
  });

  it("names the port a firewall on Linux has to let through", async () => {
    stubs.installation = "linux";
    await render(OPEN);

    shows(`If this computer has a firewall, open port ${window.location.port} in it.`);
    showsNot("Windows");
  });

  it("asks an admin of a single sign-on for no password", async () => {
    await render({ ...OPEN, needs_password: true });

    shows("Sign in there the same way as here.");
    showsNot("You also need your password.");
  });

  it("says so when the computer is in no network", async () => {
    await render({ ...OPEN, address: null });

    shows("LibrePhotos does not know its address.");
  });

  it("is changed on that computer only", async () => {
    await render({ ...OPEN, can_change: false });

    shows("You can only change this on the computer where LibrePhotos runs.");
    showsNot("Only this computer again");
  });

  it("leaves a start with an address of its own alone", async () => {
    await render({ ...OPEN, state: "given", can_change: false });

    shows("LibrePhotos was started with an address of its own.");
    showsNot("Only this computer again");
  });
});

it("explains a server without the switch", async () => {
  stubs.installation = "server";
  await render({ state: "server", can_change: false, address: null, needs_password: false });

  shows("with the name of this computer instead of localhost");
  expect(container.querySelector("button")).toBeNull();
});

it("shows everyone else the way in without the switch", async () => {
  stubs.isAdmin = false;
  await render(CLOSED);
  shows("with the name of this computer instead of localhost");
  showsNot("home network");
  expect(container.querySelector("form")).toBeNull();
});

describe("backing up a phone", () => {
  it("first lets the phone reach this computer", async () => {
    await render(CLOSED);
    shows("To back up your phone, first let it reach this computer.");
    showsNot("UhuruPhotos");
  });

  it("names the app and the address for Android, and the browser for an iPhone", async () => {
    await render(OPEN);
    shows("Install UhuruPhotos, sign in to http://192.168.1.20:8000");
    shows("Scan the code, sign in and tap the upload icon at the top.");
  });

  it("says so when uploads are off", async () => {
    stubs.upload = "off";
    await render(OPEN);
    shows("Uploads are turned off.");
    showsNot("UhuruPhotos");
  });

  it("says so without a folder to save to", async () => {
    stubs.upload = "no_scan_directory";
    await render(OPEN);
    shows("Scan directory not configured");
    showsNot("UhuruPhotos");
  });
});
