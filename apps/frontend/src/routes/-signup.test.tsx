/**
 * The sign-up page failed silently: a taken username or a refused password did
 * nothing, a sign-up refused because registration is off reloaded the form into
 * the login page, and a successful one landed on the login page without a word.
 *
 * The leading "-" keeps the TanStack router plugin from treating this file as a route.
 */
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api_client/api";
import i18n from "../i18n";
import { browserTimeZone } from "../util/browserTimeZone";
import { defined } from "../util/defined.test-utils";

// What the page hands the sign-up mutation; it always passes both callbacks.
type MutateOptions = { onSuccess: () => void; onError: (error: unknown) => void };

const stubs = vi.hoisted(() => ({
  component: undefined as React.ComponentType | undefined,
  signup: vi.fn<(variables: Record<string, string>, options: MutateOptions) => void>(),
  login: vi.fn<(credentials: { username: string; password: string }) => void>(),
  reportSignupError: vi.fn<(error: unknown) => void>(),
  signupError: vi.fn<(message: string) => void>(),
  settings: { allow_registration: true } as { allow_registration: boolean } | undefined,
}));

vi.mock("@tanstack/react-router", async () => {
  const { forwardRef, createElement } = await import("react");
  return {
    createFileRoute: () => (options?: { component?: React.ComponentType }) => {
      stubs.component = options?.component;
      return {};
    },
    Link: forwardRef<HTMLAnchorElement, { to: string; children?: React.ReactNode }>(({ to, ...rest }, ref) =>
      createElement("a", { ref, href: to, ...rest })
    ),
  };
});
vi.mock("../api_client/auth", () => ({
  useSignUpMutation: () => ({ mutate: stubs.signup, isPending: false }),
  useLoginMutation: () => ({ mutate: stubs.login, isPending: false }),
}));
vi.mock("../api_client/settings", () => ({ useGetSettingsQuery: () => ({ data: stubs.settings }) }));
vi.mock("../util/apiErrors", () => ({ reportSignupError: stubs.reportSignupError }));
vi.mock("../service/notifications", () => ({ notification: { signupError: stubs.signupError } }));

let root: ReturnType<typeof createRoot> | undefined;
let container: HTMLDivElement;

beforeAll(async () => {
  // jsdom has no matchMedia, MantineProvider needs it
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
  await import("./signup");
}, 30_000);

beforeEach(() => {
  stubs.signup.mockReset();
  stubs.login.mockReset();
  stubs.reportSignupError.mockReset();
  stubs.signupError.mockReset();
  stubs.settings = { allow_registration: true };
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  container?.remove();
});

async function renderPage() {
  const SignupPage = stubs.component;
  if (!SignupPage) {
    throw new Error("the route module did not register its component");
  }
  container = document.createElement("div");
  document.body.appendChild(container);
  const mounted = createRoot(container);
  root = mounted;
  await act(async () => {
    mounted.render(
      <MantineProvider env="test">
        <SignupPage />
      </MantineProvider>
    );
  });
}

const ALICE: Record<string, string> = {
  username: "Alice",
  email: "alice@example.com",
  firstname: "Alice",
  lastname: "Liddell",
  password: "wonderland",
  passwordConfirm: "wonderland",
};

/** Type `values` into the named inputs and submit the form. */
async function fillAndSubmitWith(values: Record<string, string>) {
  const form = defined(container.querySelector("form"));
  await act(async () => {
    Object.entries(values).forEach(([name, value]) => {
      const input = defined(form.querySelector<HTMLInputElement>(`input[name="${name}"]`));
      defined(defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")).set).call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });
  await act(async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

async function fillAndSubmit() {
  await fillAndSubmitWith(ALICE);
  const options = stubs.signup.mock.calls[0]?.[1];
  if (!options) {
    throw new Error("submitting the form did not sign up");
  }
  return options;
}

describe("the sign-up page", () => {
  it("signs the new user straight in", async () => {
    await renderPage();
    const options = await fillAndSubmit();

    expect(stubs.signup).toHaveBeenCalledWith(
      {
        email: "alice@example.com",
        first_name: "Alice",
        last_name: "Liddell",
        username: "alice",
        password: "wonderland",
        default_timezone: browserTimeZone(),
      },
      expect.anything()
    );
    await act(async () => options.onSuccess());
    expect(stubs.login).toHaveBeenCalledWith({ username: "alice", password: "wonderland" });
  });

  it("reports a rejected sign-up", async () => {
    await renderPage();
    const options = await fillAndSubmit();
    const taken = new ApiError("Bad Request", 400, "A user with that username already exists.");

    await act(async () => options.onError(taken));

    expect(stubs.reportSignupError).toHaveBeenCalledWith(taken);
  });

  it("says registration is off when the server refuses an anonymous sign-up", async () => {
    await renderPage();
    const options = await fillAndSubmit();

    await act(async () => options.onError(new ApiError("Authentication failed", 401)));

    expect(stubs.signupError).toHaveBeenCalledWith(i18n.t("login.registrationdisabled"));
    expect(stubs.reportSignupError).not.toHaveBeenCalled();
  });

  it("shows a notice instead of the form when registration is off", async () => {
    stubs.settings = { allow_registration: false };
    await renderPage();

    expect(container.querySelector("form")).toBeNull();
    expect(container.textContent).toContain(i18n.t("login.registrationdisabled"));
    expect(container.querySelector('a[href="/login"]')?.textContent).toBe(i18n.t("passwordreset.backtologin"));
  });

  it("marks both password fields as required", async () => {
    await renderPage();

    expect(defined(container.querySelector<HTMLInputElement>('input[name="password"]')).required).toBe(true);
    expect(defined(container.querySelector<HTMLInputElement>('input[name="passwordConfirm"]')).required).toBe(true);
  });

  it("refuses a blank username, an invalid address and passwords that differ", async () => {
    await renderPage();
    await fillAndSubmitWith({ ...ALICE, username: "", email: "alice@", passwordConfirm: "wonderlant" });

    expect(stubs.signup).not.toHaveBeenCalled();
    expect(container.textContent).toContain(i18n.t("modaluseredit.errorusernamecannotbeblank"));
    expect(container.textContent).toContain(i18n.t("modaluseredit.errorinvalidemail"));
    expect(container.textContent).toContain(i18n.t("settings.password.errormustmatch"));
  });

  // #695: the hand-written pattern refused these (upper-case TLD, one-letter label, two hyphens).
  it.each(["John@Example.COM", "a@b.co", "x@my-long-domain.example.org"])("accepts %s", async email => {
    await renderPage();
    await fillAndSubmitWith({ ...ALICE, email });

    expect(stubs.signup).toHaveBeenCalledWith(expect.objectContaining({ email }), expect.anything());
  });
});
