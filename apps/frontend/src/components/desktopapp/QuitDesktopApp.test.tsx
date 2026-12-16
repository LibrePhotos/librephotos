import { serverKeys, type DesktopApp } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api_client/apiError";
import { clearBackendTrouble, reportRequestFailure } from "../../api_client/server/backendTrouble";
import i18n from "../../i18n";
import { BackendStatusGate } from "../common/BackendStatusGate";
import { QuitDesktopAppModal } from "./QuitDesktopAppModal";
import { useQuitDesktopApp } from "./useQuitDesktopApp";

const stubs = vi.hoisted(() => ({
  get: vi.fn<(endpoint: string) => Promise<unknown>>(),
  post: vi.fn<(endpoint: string, body: unknown) => Promise<unknown>>(),
  backendBack: vi.fn<() => void>(),
  error: vi.fn<(message: string) => void>(),
  uploading: false,
  dispatch: vi.fn<(action: { type: string }) => void>(),
}));

vi.mock("../../api_client/api", async importOriginal => ({
  ...(await importOriginal<typeof import("../../api_client/api")>()),
  apiClient: {
    get: (endpoint: string) => stubs.get(endpoint),
    post: (endpoint: string, body: unknown) => stubs.post(endpoint, body),
  },
}));
vi.mock("../../service/notifications", () => ({
  notification: { backendBack: stubs.backendBack, error: stubs.error },
}));
vi.mock("../upload/uploadQueueStore", () => ({
  isRunning: () => stubs.uploading,
  uploadQueueStore: { get: () => null, dispatch: stubs.dispatch },
}));

const ADMIN = { is_superuser: true };
const ON_WINDOWS: DesktopApp = {
  available: true,
  platform: "windows",
  opens_with: "desktop_icon",
  starts_with_computer: false,
  ask_to_start_with_computer: false,
};
const NOTHING: DesktopApp = {
  available: false,
  platform: null,
  opens_with: null,
  starts_with_computer: null,
  ask_to_start_with_computer: false,
};
const jobRunning = () =>
  new ApiError("Conflict", 409, null, "/desktop-app/quit/", {
    errors: [{ field: null, message: "LibrePhotos is reading photos.", code: "job_running" }],
  });

let root: Root;
let container: HTMLDivElement;
let queryClient: QueryClient;
let app: DesktopApp;
let serves: boolean;

function Page({ user }: Readonly<{ user: typeof ADMIN }>) {
  const { canQuit, requestQuit, modalProps } = useQuitDesktopApp(user);
  return (
    <>
      {canQuit && <button onClick={requestQuit}>Quit</button>}
      <QuitDesktopAppModal {...modalProps} />
    </>
  );
}

const flush = () => act(() => vi.advanceTimersByTimeAsync(0));
const wait = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
const button = (label: string) => [...document.querySelectorAll("button")].find(item => item.textContent === label);
const click = async (label: string) => {
  await act(async () => button(label)?.click());
  await flush();
};
const heading = () => document.querySelector("[role=status] h2")?.textContent ?? null;

async function render(user = ADMIN) {
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <MantineProvider env="test">
          <BackendStatusGate>
            <Page user={user} />
          </BackendStatusGate>
        </MantineProvider>
      </QueryClientProvider>
    );
  });
  await flush();
}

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
  vi.clearAllMocks();
  app = ON_WINDOWS;
  serves = true;
  stubs.uploading = false;
  stubs.get.mockImplementation(endpoint => {
    if (!serves) {
      return Promise.reject(new TypeError("Failed to fetch"));
    }
    return Promise.resolve(endpoint === "/desktop-app/" ? app : { status: "ok" });
  });
  stubs.post.mockImplementation(() => {
    serves = false;
    return Promise.resolve(app);
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  clearBackendTrouble();
  vi.useRealTimers();
});

describe("Quit LibrePhotos", () => {
  it("is not there for anything but the desktop program, and is never asked about for a member", async () => {
    app = NOTHING;
    await render();
    expect(button("Quit")).toBeUndefined();

    await act(async () => root.unmount());
    root = createRoot(container);
    queryClient.clear();
    stubs.get.mockClear();
    await render({ is_superuser: false });
    expect(button("Quit")).toBeUndefined();
    expect(stubs.get).not.toHaveBeenCalled();
  });

  it("is not there for a member who knows it is the desktop program", async () => {
    queryClient.setQueryData(serverKeys.desktopApp(), ON_WINDOWS);
    await render({ is_superuser: false });
    expect(button("Quit")).toBeUndefined();
  });

  it.each([
    ["http://localhost:8000/", true],
    ["http://127.0.0.1:8000/", true],
    ["http://[::1]:8000/", true],
    ["https://photos.example.com/", false],
    ["http://192.168.1.20:8000/", false],
  ])("is only there in a browser on the same computer (%s)", async (address, there) => {
    vi.stubGlobal("location", new URL(address));
    await render();
    expect(button("Quit") !== undefined).toBe(there);
    expect(stubs.get.mock.calls.length > 0).toBe(there);
    vi.unstubAllGlobals();
  });

  it.each([
    ["desktop_icon", "Double-click the LibrePhotos icon on your desktop"],
    ["start_menu", "Open the Start menu, type LibrePhotos"],
    ["dock", "Click LibrePhotos Server in the Dock"],
    ["applications", "Open LibrePhotos Server in your Applications folder"],
    ["app_menu", "Click LibrePhotos in your app menu"],
    ["same_way", "the same way you opened it before"],
    ["something_newer", "the same way you opened it before"],
  ])("says how to open it again (%s)", async (way, text) => {
    app = { ...ON_WINDOWS, opens_with: way };
    await render();
    await click("Quit");
    expect(heading()).toBe("LibrePhotos is closed");
    expect(document.body.textContent).toContain(text);
    expect(document.body.textContent).toContain("This page then goes on by itself.");
    expect(document.title).toBe("Closed · LibrePhotos");
  });

  it("quits at once and goes on by itself when it is open again", async () => {
    await render();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    await click("Quit");
    expect(stubs.post).toHaveBeenCalledExactlyOnceWith("/desktop-app/quit/", { force: false });
    await wait(3600);
    expect(heading()).toBe("LibrePhotos is closed");
    serves = true;
    await wait(5);
    expect(heading()).toBeNull();
    expect(button("Quit")).toBeDefined();
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(stubs.backendBack).not.toHaveBeenCalled();
  });

  it("stays closed while the program that closes still answers", async () => {
    await render();
    stubs.post.mockResolvedValue(app);
    stubs.get.mockRejectedValue(
      new ApiError("Service Unavailable", 503, null, "/healthz/ready/", {
        errors: [{ field: null, message: "LibrePhotos is closing.", code: "closing" }],
      })
    );
    await click("Quit");
    await wait(10);
    expect(heading()).toBe("LibrePhotos is closed");
  });

  it("asks first while LibrePhotos works on the photos", async () => {
    await render();
    stubs.post.mockRejectedValueOnce(jobRunning());
    await click("Quit");
    expect(heading()).toBeNull();
    expect(document.body.textContent).toContain("it goes on the next time you open it");
    await click("Quit LibrePhotos");
    expect(stubs.post).toHaveBeenLastCalledWith("/desktop-app/quit/", { force: true });
    expect(heading()).toBe("LibrePhotos is closed");
  });

  it("can be kept open", async () => {
    await render();
    stubs.post.mockRejectedValueOnce(jobRunning());
    await click("Quit");
    await click("Keep it open");
    expect(stubs.post).toHaveBeenCalledTimes(1);
    expect(heading()).toBeNull();
  });

  it("asks before it stops an upload", async () => {
    stubs.uploading = true;
    await render();
    await click("Quit");
    expect(stubs.post).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Some photos are not uploaded yet.");
    await click("Quit LibrePhotos");
    expect(stubs.dispatch).toHaveBeenCalledExactlyOnceWith({ type: "cancel" });
    expect(stubs.post).toHaveBeenCalledExactlyOnceWith("/desktop-app/quit/", { force: true });
  });

  it("says so when it did not work", async () => {
    await render();
    stubs.post.mockRejectedValueOnce(new ApiError("Forbidden", 403));
    await click("Quit");
    expect(stubs.error).toHaveBeenCalledExactlyOnceWith("LibrePhotos could not be closed. Try again in a moment.");
    expect(heading()).toBeNull();
  });
});

describe("another page of a desktop program that does not answer", () => {
  const notAnswering = async () => {
    await render();
    serves = false;
    await act(async () => reportRequestFailure(new TypeError("Failed to fetch")));
    await flush();
  };

  it("says it is closed after half a minute", async () => {
    await notAnswering();
    expect(heading()).toBe("LibrePhotos is not answering");
    await wait(31);
    expect(heading()).toBe("LibrePhotos is closed");
    serves = true;
    await wait(5);
    expect(heading()).toBeNull();
    expect(stubs.backendBack).toHaveBeenCalledTimes(1);
  });

  it("does not say so while an update restarts it", async () => {
    queryClient.setQueryData(serverKeys.updates(), { install: { state: "restarting" } });
    await notAnswering();
    await wait(120);
    expect(heading()).toBe("LibrePhotos is not answering");
  });

  it("does not say so for a server somewhere else", async () => {
    app = NOTHING;
    await notAnswering();
    await wait(120);
    expect(heading()).toBe("LibrePhotos is not answering");
  });
});
