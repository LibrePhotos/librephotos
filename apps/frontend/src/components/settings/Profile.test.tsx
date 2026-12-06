/**
 * The Profile page collects edits and offers them in the "Save changes?" dialog: Save sends them,
 * Cancel puts the stored values back. The password fields are open, labelled like the others; a
 * typed password goes with the save, both fields emptied again is no change, and Cancel or a save
 * leaves them empty again (#2197).
 */
import type { User } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api_client/apiError";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { Profile } from "./Profile";

type SaveCallbacks = { onSuccess?: () => void; onError?: (error: unknown) => void };

const stubs = vi.hoisted(() => ({
  user: {} as Record<string, unknown>,
  updateUser: vi.fn<(user: Partial<User>, callbacks: SaveCallbacks) => void>(),
}));

vi.mock("../../api_client/urls", () => ({ serverAddress: "" }));
vi.mock("../../api_client/auth/hooks", () => ({
  useAccessToken: () => ({ data: { access: { user_id: 1, is_admin: false } } }),
  useSsoConfigQuery: () => ({
    data: {
      enabled: true,
      label: "",
      providers: [{ id: "keycloak", name: "Keycloak", login_url: "/api/accounts/oidc/keycloak/login/" }],
    },
  }),
}));
vi.mock("../../api_client/user/hooks", () => ({
  useFetchUserSelfDetailsQuery: () => ({ data: stubs.user }),
  useUpdateAvatarMutation: () => ({ mutate: () => {} }),
  useUpdateUserMutation: () => ({ mutate: stubs.updateUser, isPending: false }),
}));
// Leaving the page is covered in SaveChangesDialog.leaving.test.tsx, under a real router.
vi.mock("./useUnsavedChangesGuard", () => ({ useUnsavedChangesGuard: () => ({ status: "idle" }) }));
vi.mock("./AskEachTimeCard", () => ({ AskEachTimeCard: () => null }));
vi.mock("react-avatar-editor", () => ({ default: () => null }));
vi.mock("react-dropzone", () => ({ default: () => null }));

beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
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
  // jsdom has no ResizeObserver, Mantine's Select needs it
  globalThis.ResizeObserver = class ResizeObserverStub implements ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

let container: HTMLDivElement;
let root: Root;

async function renderProfile() {
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MantineProvider env="test">
          <Profile />
        </MantineProvider>
      </QueryClientProvider>
    );
  });
}

beforeEach(async () => {
  stubs.updateUser.mockReset();
  stubs.user = {
    id: 1,
    username: "mara",
    email: "mara@example.com",
    first_name: "Mara",
    last_name: "Lind",
    public_sharing: false,
    scan_directory: "/data/mara",
    avatar_url: null,
    has_password: true,
  };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await renderProfile();
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});

// React tracks the previous value on the node itself, so a plain assignment is swallowed.
const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    setInputValue?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function inputLabelled(text: string): HTMLInputElement {
  const label = Array.from(container.querySelectorAll("label")).find(element => element.textContent === text);
  const input = label?.htmlFor ? document.getElementById(label.htmlFor) : null;
  if (!(input instanceof HTMLInputElement)) throw new Error(`no input labelled "${text}"`);
  return input;
}

const passwordInputs = () => [...container.querySelectorAll<HTMLInputElement>('input[type="password"]')];
const currentPasswordInput = () => container.querySelector<HTMLInputElement>('input[name="current_password"]');
const saveDialog = () => container.querySelector('[data-testid="save-changes-dialog"]');
const dialogButton = (label: string) =>
  defined(
    Array.from(saveDialog()?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
      element => element.textContent === label
    ),
    `the dialog's ${label} button`
  );
const sentUser = () => defined(stubs.updateUser.mock.calls[0], "the save request")[0];

async function typeNewPassword(password: string) {
  for (const input of passwordInputs()) {
    await type(input, password);
  }
}

describe("Profile", () => {
  it("offers to save an edited name, and sends the edits without the read-only fields", async () => {
    expect(saveDialog()).toBeNull();

    await type(inputLabelled("First name"), "Marlene");
    await act(async () => dialogButton("Update").click());

    expect(sentUser()).toMatchObject({ id: 1, username: "mara", first_name: "Marlene", last_name: "Lind" });
    expect(sentUser()).not.toHaveProperty("scan_directory");
    expect(sentUser()).not.toHaveProperty("password");
  });

  it("puts the stored values back on Cancel", async () => {
    await type(inputLabelled("First name"), "Marlene");
    await act(async () => dialogButton("Cancel").click());

    expect(inputLabelled("First name").value).toBe("Mara");
    expect(saveDialog()).toBeNull();
    expect(stubs.updateUser).not.toHaveBeenCalled();
  });

  it("saves a new password typed twice", async () => {
    await typeNewPassword("s3cret!!");
    await act(async () => dialogButton("Update").click());

    expect(sentUser()).toMatchObject({ id: 1, password: "s3cret!!" });
  });

  it("asks for the current password with a new password and sends it", async () => {
    expect(currentPasswordInput()).toBeNull();
    await typeNewPassword("s3cret!!");
    await type(defined(currentPasswordInput()), "old-pass");
    await act(async () => dialogButton("Update").click());

    expect(sentUser()).toMatchObject({ id: 1, password: "s3cret!!", current_password: "old-pass" });
  });

  it("asks for the current password when the email changes", async () => {
    await type(inputLabelled("Email"), "new@example.com");
    await type(defined(currentPasswordInput()), "old-pass");
    await act(async () => dialogButton("Update").click());

    expect(sentUser()).toMatchObject({ email: "new@example.com", current_password: "old-pass" });
  });

  it("does not ask an account without a password for one", async () => {
    stubs.user = { ...stubs.user, has_password: false };
    await renderProfile();

    await type(inputLabelled("Email"), "new@example.com");
    await act(async () => dialogButton("Update").click());

    expect(currentPasswordInput()).toBeNull();
    expect(sentUser()).toMatchObject({ email: "new@example.com" });
    expect(sentUser()).not.toHaveProperty("current_password");
  });

  it("offers to sign in again with single sign-on when the server asks for it", async () => {
    const reauthenticate = new ApiError("API error: 403", 403, "Sign in again", "/user/1/", {
      errors: [{ field: null, message: "Sign in again", code: "reauthentication_required" }],
    });
    stubs.updateUser.mockImplementation((_user, callbacks) => callbacks.onError?.(reauthenticate));
    stubs.user = { ...stubs.user, has_password: false };
    await renderProfile();
    await type(inputLabelled("Email"), "new@example.com");
    await act(async () => dialogButton("Update").click());

    const signInAgain = container.querySelector<HTMLAnchorElement>('[data-testid="sign-in-again"] a');
    expect(signInAgain?.textContent).toBe("Sign in again");
    expect(signInAgain?.getAttribute("href")).toBe("/api/accounts/oidc/keycloak/login/");
  });

  it("offers to save a password as soon as one is typed, and asks for the retype on Save", async () => {
    expect(saveDialog()).toBeNull();
    expect(inputLabelled("New password").disabled).toBe(false);

    await type(defined(passwordInputs()[0]), "s3cret!!");
    await act(async () => dialogButton("Update").click());

    expect(stubs.updateUser).not.toHaveBeenCalled();
    expect(container.textContent).toContain("You must retype the password");
  });

  it("does not save a password once both fields are emptied again", async () => {
    await typeNewPassword("s3cret!!");
    await typeNewPassword("");
    await type(inputLabelled("First name"), "Marlene");
    await act(async () => dialogButton("Update").click());

    expect(sentUser()).toMatchObject({ first_name: "Marlene" });
    expect(sentUser()).not.toHaveProperty("password");
  });

  // #2197: Cancel dropped the password from the pending save but left it on screen, unlocked.
  it("empties the password fields on Cancel", async () => {
    await typeNewPassword("s3cret!!");
    await act(async () => dialogButton("Cancel").click());

    expect(passwordInputs().map(input => input.value)).toEqual(["", ""]);
    expect(saveDialog()).toBeNull();
  });

  it("empties the password fields after a save", async () => {
    stubs.updateUser.mockImplementation((_user, callbacks) => callbacks.onSuccess?.());
    await typeNewPassword("s3cret!!");
    await act(async () => dialogButton("Update").click());

    expect(passwordInputs().map(input => input.value)).toEqual(["", ""]);
    expect(saveDialog()).toBeNull();
  });
});
