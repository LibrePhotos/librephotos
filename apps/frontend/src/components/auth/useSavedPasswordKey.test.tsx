import { MantineProvider, PasswordInput } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { useSavedPasswordKey } from "./useSavedPasswordKey";

let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement;

function Field() {
  const passwordKey = useSavedPasswordKey();
  return <PasswordInput aria-label="Password" {...passwordKey} />;
}

function render() {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root?.render(
      <MantineProvider env="test">
        <Field />
      </MantineProvider>
    )
  );
}

const key = () => host.querySelector<HTMLButtonElement>('button[aria-label="Fill in from Passwords"]');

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
  await i18n.changeLanguage("en");
});

afterEach(() => {
  act(() => root?.unmount());
  host.remove();
  window.webkit = undefined;
});

describe("the key in a password field", () => {
  it("is not there in a browser, which fills in passwords itself", () => {
    render();
    expect(key()).toBeNull();
  });

  it("is not there in a web view without the Mac app's channel", () => {
    window.webkit = { messageHandlers: {} };
    render();
    expect(key()).toBeNull();
  });

  it("puts the cursor in the field, then asks the Mac app for the list", () => {
    const focusedWhenAsked: (Element | null)[] = [];
    const postMessage = vi.fn(() => void focusedWhenAsked.push(document.activeElement));
    window.webkit = { messageHandlers: { librephotosPasswords: { postMessage } } };
    render();
    act(() => defined(key()).click());
    expect(postMessage).toHaveBeenCalledOnce();
    expect(focusedWhenAsked).toEqual([defined(host.querySelector("input"))]);
  });
});
