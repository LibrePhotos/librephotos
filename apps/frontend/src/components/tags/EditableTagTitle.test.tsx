import { ApiError } from "@librephotos/api-client";
import type { RenameTagParams } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { EditableTagTitle } from "./EditableTagTitle";

type Callbacks = { onSuccess?: () => void; onError?: (error: Error) => void };

const stubs = vi.hoisted(() => ({
  rename: vi.fn<(params: RenameTagParams, callbacks: Callbacks) => void>(),
  options: [] as unknown[],
}));

vi.mock("../../api_client/tags/hooks", () => ({
  useFetchTagsQuery: () => ({
    data: [
      { id: 7, name: "Italy" },
      { id: 8, name: "Rome" },
    ],
  }),
  useRenameTagMutation: (options: unknown) => {
    stubs.options.push(options);
    const [isPending, setPending] = useState(false);
    const mutate = (params: RenameTagParams, callbacks: Callbacks) => {
      setPending(true);
      stubs.rename(params, {
        onSuccess: () => {
          setPending(false);
          callbacks.onSuccess?.();
        },
        onError: error => {
          setPending(false);
          callbacks.onError?.(error);
        },
      });
    };
    return { mutate, isPending };
  },
}));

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

let root: Root | undefined;

function Title() {
  const [editing, setEditing] = useState(false);
  return <EditableTagTitle tag={{ id: 7, name: "Italy" }} editing={editing} onEditingChange={setEditing} />;
}

async function render() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    defined(root).render(
      <MantineProvider env="test">
        <Title />
      </MantineProvider>
    )
  );
  return container;
}

beforeEach(() => {
  stubs.rename.mockReset();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
});

const field = (container: HTMLElement) =>
  container.querySelector<HTMLInputElement>(`input[aria-label="${i18n.t("tagalbum.renametag")}"]`);

async function edit(container: HTMLElement, text: string) {
  await act(async () => defined(container.querySelector("button"), "the title").click());
  const input = defined(field(container), "the name field");
  const setter = defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set);
  await act(async () => {
    setter.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}

const press = (input: HTMLInputElement, key: string) =>
  act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });

async function pressed(input: HTMLInputElement, key: string) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  await act(async () => {
    input.dispatchEvent(event);
  });
  return event;
}

describe("EditableTagTitle", () => {
  it("renames on Enter and shows the title again once saved", async () => {
    const container = await render();
    const input = await edit(container, " Italia ");
    stubs.rename.mockImplementation((_, { onSuccess }) => onSuccess?.());
    await press(input, "Enter");

    expect(stubs.rename).toHaveBeenCalledWith({ id: 7, name: "Italy", newName: "Italia" }, expect.anything());
    expect(field(container)).toBeNull();
  });

  it("cancels on Escape without a request", async () => {
    const container = await render();
    await press(await edit(container, "Italia"), "Escape");

    expect(stubs.rename).not.toHaveBeenCalled();
    expect(container.querySelector("button")?.textContent).toBe("Italy");
  });

  it("flags a name another tag has, from the cached list", async () => {
    const container = await render();
    const input = await edit(container, "Rome");
    await press(input, "Enter");

    expect(stubs.rename).not.toHaveBeenCalled();
    expect(container.textContent).toContain(i18n.t("tagalbum.tagalreadyexists", { name: "Rome" }));
  });

  it("shows the server's refusal in the field", async () => {
    const container = await render();
    const input = await edit(container, "Italia");
    stubs.rename.mockImplementation((_, { onError }) =>
      onError?.(new ApiError(400, "/tags/7/", "refused", null, "That name is not allowed."))
    );
    await press(input, "Enter");

    expect(field(container)).not.toBeNull();
    expect(container.textContent).toContain("That name is not allowed.");
  });

  it("sends one request when Enter is followed by the field losing focus, and asks for no toast", async () => {
    const container = await render();
    const input = await edit(container, "Italia");
    await press(input, "Enter");
    await act(async () => {
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      input.dispatchEvent(new FocusEvent("blur"));
    });

    expect(stubs.rename).toHaveBeenCalledTimes(1);
    expect(stubs.options).toContainEqual({ reportsErrors: true, announces: false });
  });

  it("sends again after the server refused the first name", async () => {
    const container = await render();
    const input = await edit(container, "Italia");
    stubs.rename.mockImplementationOnce((_, { onError }) => onError?.(new Error("refused")));
    await press(input, "Enter");
    await press(input, "Enter");

    expect(stubs.rename).toHaveBeenCalledTimes(2);
  });

  it("gives focus back to the title after a rename and after Escape", async () => {
    const container = await render();
    stubs.rename.mockImplementation((_, { onSuccess }) => onSuccess?.());
    await press(await edit(container, "Italia"), "Enter");
    expect(document.activeElement).toBe(container.querySelector("button"));

    await press(await edit(container, "Italia"), "Escape");
    expect(document.activeElement).toBe(container.querySelector("button"));
  });

  it("leaves focus where the user clicked after a rename saved by leaving the field", async () => {
    const container = await render();
    const search = document.createElement("input");
    document.body.appendChild(search);
    stubs.rename.mockImplementation((_, { onSuccess }) => onSuccess?.());
    const input = await edit(container, "Italia");
    expect(document.activeElement).toBe(input);
    await act(async () => search.focus());

    expect(stubs.rename).toHaveBeenCalledTimes(1);
    expect(field(container)).toBeNull();
    expect(document.activeElement).toBe(search);
    search.remove();
  });

  it("closes the field on Enter with the name unchanged, sends nothing, and keeps the key from reopening it", async () => {
    const container = await render();
    const input = await edit(container, " Italy ");
    const event = await pressed(input, "Enter");

    expect(event.defaultPrevented).toBe(true);
    expect(field(container)).toBeNull();
    expect(stubs.rename).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(container.querySelector("button"));
  });
});
