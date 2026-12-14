import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { setUpMantineDom } from "../modals/confirmModal.test-utils";
import { HeaderActionsMenu } from "./HeaderActionsMenu";
import { ViewOptionsContext } from "./viewOptionsContext";

let root: Root;

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});

beforeEach(async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MantineProvider env="test">
        <ViewOptionsContext value={<button type="button">Order</button>}>
          <HeaderActionsMenu label="More" />
        </ViewOptionsContext>
      </MantineProvider>
    )
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

const dropdown = () => document.querySelector('[role="dialog"]');

async function open() {
  await act(async () => defined(document.querySelector("button")).click());
  expect(dropdown()).not.toBeNull();
}

it("closes the view options on a click beside them", async () => {
  await open();
  await act(async () => document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
  expect(dropdown()).toBeNull();
});

it("closes the view options on Escape", async () => {
  await open();
  await act(async () =>
    defined(dropdown()).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
  );
  expect(dropdown()).toBeNull();
});
