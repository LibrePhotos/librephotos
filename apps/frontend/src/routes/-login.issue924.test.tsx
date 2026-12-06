/**
 * Repro for https://github.com/LibrePhotos/librephotos/issues/924
 *
 *   "Allow remembering credentials on login page"
 *   -> "webapp is the only alternative, but it keeps logging off sessions from time to
 *      time forcing users to sign in again."
 *
 * Browsers already offer to remember credentials, but only for forms they can
 * recognize. The HTML spec's autofill detail tokens (`autocomplete="username"` /
 * `autocomplete="current-password"`) are what tells a password manager which field is
 * which and that the pair is a sign-in, not a sign-up or a password change. Chrome,
 * Safari and Firefox all fall back to fragile heuristics without them, and the
 * heuristics are exactly what breaks on a single-page app where the login form is
 * mounted by client-side routing rather than being present in the served document.
 *
 * The login form (src/routes/login.tsx) rendered its username and password fields with
 * `name` attributes only, so nothing on the page declared the credential roles.
 *
 * This test renders the real login page and asserts the three things a password manager
 * needs: a `<form>` that submits, a username field tagged `autocomplete="username"`, and
 * a password field tagged `autocomplete="current-password"`.
 */
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { useLoginMutation } from "../api_client/auth";
import i18n from "../i18n";
// Imported statically, like every other test's subject: loading the route's
// module graph then happens while the file is collected, which has no time
// limit. Under a parallel run on a busy machine it can take many seconds, and
// in a beforeAll it kept hitting the hook timeout. The vi.mock() calls below
// are hoisted above this import, and running the module hands its page
// component to the createFileRoute stub.
import "./login";
import { defined } from "../util/defined.test-utils";

const stubs = vi.hoisted(() => ({
  login: vi.fn<ReturnType<typeof useLoginMutation>["mutate"]>(),
  noopMutation: { mutate: () => {}, isPending: false },
  component: undefined as React.ComponentType | undefined,
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => {
    // The route module hands its page component to createFileRoute's options.
    const route = (options?: { component?: React.ComponentType }) => {
      stubs.component = options?.component;
      return route;
    };
    // The page reads its validated ?redirect= target.
    route.useSearch = () => ({});
    return route;
  },
  Navigate: () => null,
  useNavigate: () => () => {},
}));
vi.mock("@tanstack/react-query", async importOriginal => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: () => {} }),
}));
vi.mock("../api_client/auth", () => ({
  useIsAuthenticatedQuery: () => ({ data: false }),
  useIsFirstTimeSetupQuery: () => ({ data: false, isLoading: false }),
  useInstallationQuery: () => ({ data: "server" }),
  useOwnComputerQuery: () => ({ data: undefined, isLoading: false }),
  useEnterOwnComputerMutation: () => ({ mutate: () => {}, isPending: false }),
  useLoginMutation: () => ({ mutate: stubs.login, isPending: false }),
  useSignUpMutation: () => stubs.noopMutation,
  useSsoConfigQuery: () => ({ data: { enabled: false, providers: [] } }),
  usePendingSetup: () => ({ step: null, isChecking: false }),
  useSaveSetupStepMutation: () => stubs.noopMutation,
}));
vi.mock("../api_client/jobs", () => ({ useScanPhotosMutation: () => stubs.noopMutation }));
vi.mock("../api_client/settings", () => ({
  useGetSettingsQuery: () => ({ data: { allow_registration: false, email_configured: false } }),
}));
vi.mock("../api_client/settings/hooks/useUpdateSettingsMutation", () => ({
  useUpdateSettingsMutation: () => stubs.noopMutation,
}));
vi.mock("../api_client/user/hooks", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: undefined }),
  useUpdateUserScanDirectoryMutation: () => stubs.noopMutation,
}));
vi.mock("../components/setup/DirectoryPicker", () => ({ DirectoryPicker: () => null }));
// Only reached when a sign-up or a scan-directory save fails. The real module
// pulls in the whole @librephotos/api-client (zod schemas included) and the
// notification service, roughly 40 modules this test never uses.
vi.mock("../util/apiErrors", () => ({ reportSignupError: () => {}, reportUserSaveError: () => {} }));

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
});

async function renderLoginPage() {
  // The route component renders the sign-in form when this is not a first-time setup,
  // which the useIsFirstTimeSetupQuery mock above guarantees.
  const LoginPage = stubs.component;
  if (!LoginPage) throw new Error("the login route registered no component");
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider>
        <LoginPage />
      </MantineProvider>
    );
  });
  return {
    container,
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

describe("issue #924 - browsers cannot offer to remember the login credentials", () => {
  it("marks the sign-in fields with the autofill tokens a password manager looks for", async () => {
    const { container, cleanup } = await renderLoginPage();

    const form = container.querySelector("form");
    expect(form).not.toBeNull();

    const username = defined(form).querySelector<HTMLInputElement>('input[name="username"]');
    const password = defined(form).querySelector<HTMLInputElement>('input[name="password"]');
    expect(username).not.toBeNull();
    expect(password).not.toBeNull();

    expect(defined(password).type).toBe("password");
    expect(defined(username).getAttribute("autocomplete")).toBe("username");
    expect(defined(password).getAttribute("autocomplete")).toBe("current-password");

    await cleanup();
  });

  it("submits through the form so the browser sees a credential submission", async () => {
    const { container, cleanup } = await renderLoginPage();
    const form = defined(container.querySelector("form"));

    const username = defined(form.querySelector<HTMLInputElement>('input[name="username"]'));
    const password = defined(form.querySelector<HTMLInputElement>('input[name="password"]'));

    // A submit button inside the form, not a bare onClick handler: browsers treat the
    // form's submit event as the signal that credentials were used.
    expect(form.querySelector('button[type="submit"]')).not.toBeNull();

    stubs.login.mockClear();
    await act(async () => {
      username.focus();
      defined(defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")).set).call(
        username,
        "Alice"
      );
      username.dispatchEvent(new Event("input", { bubbles: true }));
      defined(defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")).set).call(
        password,
        "hunter2"
      );
      password.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(stubs.login).toHaveBeenCalledWith({ username: "Alice", password: "hunter2" });

    await cleanup();
  });
});
