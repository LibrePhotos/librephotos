import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import type { UploadAvailability } from "../upload/useCanUpload";
import { PhoneBackupButton } from "./PhoneBackupButton";

const stubs = vi.hoisted(() => ({ upload: "ready" as UploadAvailability, isAdmin: false, demo: false }));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: { children: React.ReactNode; to: string; "aria-label"?: string }) => (
    <a href={to} aria-label={rest["aria-label"]}>
      {children}
    </a>
  ),
}));
vi.mock("../upload/useCanUpload", () => ({ useCanUpload: () => stubs.upload }));
vi.mock("../demo/useDemoSite", () => ({ useDemoSite: () => stubs.demo }));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: { is_superuser: stubs.isAdmin } }),
}));

let root: Root;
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
  Object.assign(stubs, { upload: "ready", isAdmin: false, demo: false });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function links(): Promise<(string | null)[]> {
  await act(async () =>
    root.render(
      <MantineProvider env="test">
        <PhoneBackupButton />
      </MantineProvider>
    )
  );
  return [...container.querySelectorAll("a")].map(each => each.getAttribute("href"));
}

it("leads everyone to the phone page", async () => {
  expect(await links()).toEqual(["/devices"]);
  expect(container.querySelector('a[aria-label="Back up your phone"]')).not.toBeNull();
});

it("stays away while uploads are off, except for an admin, who can turn them on", async () => {
  stubs.upload = "off";
  expect(await links()).toEqual([]);
  stubs.isAdmin = true;
  expect(await links()).toHaveLength(1);
});

it("stays away from the demo site", async () => {
  stubs.demo = true;
  stubs.isAdmin = true;
  expect(await links()).toEqual([]);
});
