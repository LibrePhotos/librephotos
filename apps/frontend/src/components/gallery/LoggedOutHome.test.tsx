import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { writeOpenKey } from "../../util/storage";
import { LoggedOutHome } from "./LoggedOutHome";

vi.mock("@tanstack/react-router", () => ({ Navigate: ({ to }: { to: string }) => <p>{to}</p> }));
vi.mock("../../api_client/settings/hooks", () => ({
  useGetSettingsQuery: () => ({ data: { public_gallery: "everyone" }, isPending: false }),
}));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  sessionStorage.clear();
});

function home(): string | null {
  const container = document.createElement("div");
  const root = createRoot(container);
  act(() => root.render(<LoggedOutHome redirect="/" />));
  const { textContent } = container;
  act(() => root.unmount());
  return textContent;
}

it("shows visitors the public gallery", () => {
  expect(home()).toBe("/public");
});

it("shows the owner's window the owner's photos", () => {
  writeOpenKey("a.good.key");

  expect(home()).toBe("/login");
});
