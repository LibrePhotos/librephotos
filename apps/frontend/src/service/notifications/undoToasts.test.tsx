import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { SAVE_TIMEOUT_MS } from "../../util/settleWithin";
import { toast } from "./toast";

type Undo = () => Promise<unknown>;

let root: ReturnType<typeof createRoot>;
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

beforeEach(async () => {
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MantineProvider>
        <Notifications autoClose={3000} />
      </MantineProvider>
    )
  );
});

afterEach(async () => {
  await act(async () => ["photos-undo", "photos", "undo-unconfirmed"].forEach(id => toast.hide(id)));
  await pass(1000);
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

const pass = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
const shown = () => document.querySelectorAll('[role="alert"]');
const undoButton = () =>
  defined(Array.from(document.querySelectorAll("button")).find(button => button.textContent === "Undo"));
const settled = (): Undo => vi.fn<Undo>(() => Promise.resolve());
const change = (undo?: Undo, count = 1) =>
  act(async () => toast.successCounted("photos", count, total => `${total} changed`, { undo }));

describe("a toast with an Undo, as Mantine shows it", () => {
  it("stays its full time after the last change it adds up", async () => {
    await change(settled());
    await pass(7900);
    await change(settled());
    await pass(7900);
    await pass(50);
    expect(shown()[0]?.textContent).toContain("2 changed");

    await change(settled());
    await pass(7900);
    expect(shown()[0]?.textContent).toContain("3 changed");
    await pass(200);
    await pass(1000);
    expect(shown()).toHaveLength(0);
  });

  it("undoes on a click while it is already fading out, once", async () => {
    const undo = settled();
    await change(undo);
    await pass(8010);
    const button = undoButton();

    await act(async () => button.click());
    await act(async () => button.click());

    expect(undo).toHaveBeenCalledOnce();
  });

  it("goes on with the changes left when one of them cannot be undone", async () => {
    const first = settled();
    const last = settled();
    await change(first);
    await change(() => Promise.reject(new Error("offline")));
    await change(last);

    await act(async () => undoButton().click());
    await pass(0);

    expect(last).toHaveBeenCalledOnce();
    expect(first).toHaveBeenCalledOnce();
  });

  it("goes on after 30 seconds without an answer, and says that the undo is not confirmed", async () => {
    const first = settled();
    await change(first);
    await change(() => new Promise(() => {}));

    await act(async () => undoButton().click());
    await pass(SAVE_TIMEOUT_MS - 1);
    expect(first).not.toHaveBeenCalled();
    expect(shown()).toHaveLength(0);

    await pass(1);
    expect(first).toHaveBeenCalledOnce();
    expect(shown()[0]?.textContent).toContain("The server has not confirmed the undo yet.");
  });

  it("does not count a change it cannot undo", async () => {
    await change(settled(), 2);
    await change(undefined, 500);

    expect(Array.from(shown(), element => element.textContent)).toEqual(["2 changedUndo", "500 changed"]);
  });

  it("stays while its Undo button has the keyboard focus", async () => {
    const undo = settled();
    await change(undo);
    await act(async () => undoButton().focus());
    await pass(20_000);
    await change(settled());
    await pass(20_000);
    expect(shown()[0]?.textContent).toContain("2 changed");

    await act(async () => undoButton().blur());
    await pass(8100);
    await pass(1000);
    expect(shown()).toHaveLength(0);
    expect(undo).not.toHaveBeenCalled();
  });

  it("leaves a toast shown after it alone when its Undo is clicked twice", async () => {
    const old = settled();
    const fresh = settled();
    await change(old);
    const oldButton = undoButton();
    await act(async () => oldButton.click());
    await pass(1000);
    await change(fresh);

    await act(async () => oldButton.click());

    expect(old).toHaveBeenCalledOnce();
    expect(fresh).not.toHaveBeenCalled();
    expect(shown()[0]?.textContent).toContain("1 changed");
  });
});
