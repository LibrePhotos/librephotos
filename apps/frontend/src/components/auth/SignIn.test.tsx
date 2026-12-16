import type { Installation, OpenedWindow, OwnComputer, OwnWindowPage } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api_client/api";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { readOpenKey, writeOpenKey } from "../../util/storage";
import { SignIn } from "./SignIn";

type WindowAnswer = { isIdle: boolean; isPending: boolean; data?: OpenedWindow; variables?: OwnWindowPage };

const stubs = vi.hoisted(() => ({
  isAuthenticated: false,
  installation: "windows_installed" as Installation,
  own: undefined as OwnComputer | undefined,
  asked: vi.fn<(options: { enabled: boolean }) => void>(),
  enter: vi.fn<(key: string, options: { onSettled?: () => void }) => void>(),
  open: vi.fn<(page: OwnWindowPage) => void>(),
  refused: null as Error | null,
  answer: { isIdle: true, isPending: false } as WindowAnswer,
}));

vi.mock("@tanstack/react-router", () => ({ Navigate: ({ href }: { href: string }) => <p>goes to {href}</p> }));
vi.mock("../../api_client/auth", () => ({
  useIsAuthenticatedQuery: () => ({ data: stubs.isAuthenticated }),
  useInstallationQuery: () => ({ data: stubs.installation }),
  useOwnComputerQuery: (options: { enabled: boolean }) => {
    stubs.asked(options);
    return { data: options.enabled ? stubs.own : undefined, isLoading: options.enabled && stubs.own === undefined };
  },
  useEnterOwnComputerMutation: () => ({ mutate: stubs.enter, error: stubs.refused }),
  useOpenOwnWindowMutation: () => ({ mutate: stubs.open, ...stubs.answer }),
  useLoginMutation: () => ({ mutate: () => {}, isPending: false }),
  useSsoConfigQuery: () => ({ data: undefined }),
}));
vi.mock("../../api_client/settings", () => ({ useGetSettingsQuery: () => ({ data: { email_configured: false } }) }));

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
  sessionStorage.clear();
  stubs.isAuthenticated = false;
  stubs.installation = "windows_installed";
  stubs.own = { here: true, entry: "password", asks: false };
  stubs.answer = { isIdle: true, isPending: false };
  stubs.refused = null;
  stubs.asked.mockReset();
  stubs.enter.mockReset();
  stubs.open.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <MantineProvider env="test">
        <main>
          <SignIn redirect="/albums" />
        </main>
      </MantineProvider>
    )
  );
}

const press = (label: string) =>
  act(() => defined([...container.querySelectorAll("button")].find(each => each.textContent === label)).click());

function status(): string | null | undefined {
  render();
  const text = container.querySelector('[role="status"]')?.textContent;
  act(() => root?.unmount());
  return text;
}

describe("a window the program opened", () => {
  it("signs in with its key once, without a page in between", () => {
    writeOpenKey("a.good.key");
    render();

    expect(stubs.enter).toHaveBeenCalledExactlyOnceWith("a.good.key", expect.anything());
    expect(readOpenKey()).toBeNull();
    expect(container.querySelector("main")?.textContent).toBe("");
  });

  it("shows how else to get in when its key is refused", () => {
    stubs.own = { here: true, entry: "window", asks: false };
    stubs.enter.mockImplementation((_key, options) => options.onSettled?.());
    writeOpenKey("an.old.key");
    render();

    expect(container.textContent).toContain("Open your photos");
  });

  it("says who asks before it shows the photos", () => {
    stubs.own = { here: true, entry: "window", asks: true };
    writeOpenKey("a.good.key");

    expect(status()).toBe("Windows asks if it is you. Confirm in its window.");
  });

  it("can be opened again after a question nobody confirmed", () => {
    stubs.own = { here: true, entry: "window", asks: true };
    stubs.refused = new ApiError("refused", 409, null, "/own-computer/enter/", { errors: [{ code: "not_confirmed" }] });
    stubs.enter.mockImplementation((_key, options) => options.onSettled?.());
    writeOpenKey("a.good.key");
    render();

    expect(container.textContent).toContain("Windows asks if it is you first.");
    expect(container.textContent).toContain("You did not confirm that it is you. Nothing has changed.");
    press("Open LibrePhotos");
    expect(stubs.open).toHaveBeenCalledExactlyOnceWith("photos");
  });

  it("keeps its key while somebody is signed in", () => {
    stubs.isAuthenticated = true;
    writeOpenKey("a.good.key");
    render();

    expect(stubs.enter).not.toHaveBeenCalled();
    expect(container.querySelector("main")?.textContent).toBe("goes to /albums");
  });
});

describe("the sign-in page on the own computer", () => {
  it("asks the program for a window when there is no password", () => {
    stubs.own = { here: true, entry: "window", asks: false };
    render();
    expect(container.querySelector("input")).toBeNull();
    expect(container.textContent).toContain("You have no password. LibrePhotos opens your photos in a new window.");
    press("Open LibrePhotos");

    expect(stubs.open).toHaveBeenCalledExactlyOnceWith("photos");
  });

  it("says whether a window opened", () => {
    stubs.own = { here: true, entry: "window", asks: false };
    for (const [answer, text] of [
      ["opened", "A new window opens. You can close this one."],
      ["not_opened", "No window opened. Quit LibrePhotos and open it again."],
    ] as const) {
      stubs.answer = { isIdle: false, isPending: false, data: { answer } };
      expect(status()).toBe(text);
    }
  });

  it("says who asks while the computer asks if it is them", () => {
    stubs.answer = { isIdle: false, isPending: true, variables: "password" };
    expect(status()).toBe("Windows asks if it is you. Confirm in its window.");
    stubs.installation = "macos";
    expect(status()).toBe("Your Mac asks if it is you. Confirm in its window.");
  });

  it("says that nothing changed without a confirmation", () => {
    stubs.answer = { isIdle: false, isPending: false, data: { answer: "cancelled" } };
    expect(status()).toBe(
      "You did not confirm that it is you. Nothing has changed. If you cannot confirm it, use a command. Show how"
    );
    stubs.answer = { isIdle: false, isPending: false, data: { answer: "busy" } };
    expect(status()).toBe(
      "There is already a window that asks if it is you. Use that one. If you do not see it, quit LibrePhotos and open it again."
    );
  });

  it("names the command where the computer cannot ask", () => {
    stubs.answer = { isIdle: false, isPending: false, data: { answer: "unavailable" } };
    expect(status()).toContain("Use the command librephotos.exe manage changepassword instead. Show how");
    stubs.installation = "macos";
    expect(status()).toContain("Use the command LibrePhotos Server manage changepassword instead. Show how");
    stubs.installation = "linux";
    expect(status()).toContain("Use the command librephotos manage changepassword instead. Show how");
  });

  it("asks for a password first once others can connect", () => {
    stubs.own = { here: true, entry: "password_first", asks: false };
    render();
    press("Choose a password");

    expect(stubs.open).toHaveBeenCalledExactlyOnceWith("password");
  });

  it("helps with a forgotten password", () => {
    render();
    expect(container.querySelector('input[name="password"]')).not.toBeNull();
    press("Choose a new one on this computer");

    expect(stubs.open).toHaveBeenCalledExactlyOnceWith("password");
  });

  it("shows nothing until it knows which of them it is", () => {
    stubs.own = undefined;
    render();

    expect(container.querySelector("main")?.textContent).toBe("");
  });
});

it("names the command where the program cannot open a window that is safe", () => {
  stubs.own = { here: false, entry: "password", asks: false };
  render();

  expect(container.textContent).toContain("with the command manage.py changepassword");
});

describe("the sign-in page of a server", () => {
  it("asks for the password at once and says who can help", () => {
    stubs.installation = "server";
    render();

    expect(stubs.asked).toHaveBeenLastCalledWith({ enabled: false });
    expect(container.textContent).toContain(
      "Forgot your password? The person who runs LibrePhotos can set a new one with the command manage.py changepassword."
    );
  });
});
