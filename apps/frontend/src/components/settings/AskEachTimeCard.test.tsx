import type { Installation, OwnComputer } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../../api_client/api";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { AskEachTimeCard } from "./AskEachTimeCard";

const stubs = vi.hoisted(() => ({
  installation: "windows_installed" as Installation,
  own: undefined as OwnComputer | undefined,
  asked: vi.fn<(options: { enabled: boolean }) => void>(),
  save: vi.fn<(ask: boolean) => void>(),
  state: { isPending: false, variables: undefined as boolean | undefined, error: null as Error | null },
}));

vi.mock("../../api_client/auth", () => ({
  useInstallationQuery: () => ({ data: stubs.installation }),
  useOwnComputerQuery: (options: { enabled: boolean }) => {
    stubs.asked(options);
    return { data: options.enabled ? stubs.own : undefined };
  },
  useAskEachTimeMutation: () => ({ mutate: stubs.save, ...stubs.state }),
}));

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
  stubs.own = { here: true, entry: "window", asks: false };
  stubs.state = { isPending: false, variables: undefined, error: null };
  stubs.save.mockReset();
  stubs.asked.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  act(() => root?.unmount());
  container.remove();
});

function render(hasPassword = false) {
  root = createRoot(container);
  act(() =>
    root?.render(
      <MantineProvider env="test">
        <main>
          <AskEachTimeCard user={{ has_password: hasPassword }} />
        </main>
      </MantineProvider>
    )
  );
}

const text = () => container.querySelector("main")?.textContent;
const switchInput = () => defined(container.querySelector<HTMLInputElement>('input[type="checkbox"]'));

it("lets Windows ask each time", () => {
  render();
  expect(text()).toContain("This keeps out people who sit down at your computer");
  expect(switchInput().checked).toBe(false);
  act(() => switchInput().click());

  expect(stubs.save).toHaveBeenCalledExactlyOnceWith(true);
});

it("says who asks meanwhile", () => {
  stubs.state = { isPending: true, variables: true, error: null };
  render();

  expect(switchInput().checked).toBe(true);
  expect(text()).toContain("Windows asks if it is you. Confirm in its window.");
});

it("stays as it was without a confirmation", () => {
  stubs.installation = "macos";
  stubs.own = { here: true, entry: "window", asks: true };
  const body = { errors: [{ code: "not_confirmed" }] };
  stubs.state = { isPending: false, variables: false, error: new ApiError("refused", 409, null, "/", body) };
  render();

  expect(switchInput().checked).toBe(true);
  expect(text()).toContain("Let my Mac ask who I am each time");
  expect(text()).toContain("You did not confirm that it is you. Nothing has changed.");
});

it("names the command only where the computer asked before and no longer can", () => {
  const body = { errors: [{ code: "cannot_ask" }] };
  stubs.state = { isPending: false, variables: true, error: new ApiError("refused", 409, null, "/", body) };
  render();

  expect(text()).toContain("Windows could not check that it is you");
  expect(text()).not.toContain("manage changepassword");
  act(() => root?.unmount());
  stubs.own = { here: true, entry: "window", asks: true };
  render();

  expect(text()).toContain("Use the command librephotos.exe manage changepassword instead. Show how");
});

it("is not for an account with a password, and not where others can connect", () => {
  render(true);
  expect(stubs.asked).toHaveBeenLastCalledWith({ enabled: false });
  expect(text()).toBe("");
  act(() => root?.unmount());
  stubs.own = { here: true, entry: "password_first", asks: false };
  render();

  expect(text()).toBe("");
});
