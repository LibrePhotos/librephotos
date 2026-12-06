/**
 * "Remember me" on the login page (#2024): a checkbox in the password form, offered when the
 * server sends a day count, whose choice goes along with the credentials. "Forgot password?" sits
 * with the links under the button, and the box says what it does only while it is ticked.
 */
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import type { ForgottenPasswordPlace } from "./ForgottenPassword";
import { LoginForm } from "./LoginForm";

type Credentials = { username: string; password: string; remember_me?: boolean };
type Settings = {
  remember_me_days?: number;
  email_configured?: boolean;
  allow_registration?: boolean;
  demo_site?: boolean;
  demo_username?: string;
  demo_password?: string;
};
type SsoConfig = { enabled: boolean; label: string; providers: { id: string; name: string; login_url: string }[] };

const stubs = vi.hoisted(() => {
  const settings: { current: Settings | undefined } = { current: undefined };
  const sso: { current: SsoConfig | undefined } = { current: undefined };
  return { login: vi.fn<(credentials: Credentials) => void>(), settings, sso };
});

vi.mock("../../api_client/auth", () => ({
  useInstallationQuery: () => ({ data: "windows_installed" }),
  useOpenOwnWindowMutation: () => ({ mutate: () => {}, isIdle: true, isPending: false }),
  useLoginMutation: () => ({ mutate: stubs.login, isPending: false }),
  useSsoConfigQuery: () => ({ data: stubs.sso.current }),
}));
vi.mock("../../api_client/settings", () => ({
  useGetSettingsQuery: () => ({ data: stubs.settings.current }),
}));

let root: ReturnType<typeof createRoot> | undefined;
let container: HTMLDivElement | undefined;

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

beforeEach(() => {
  stubs.login.mockReset();
  stubs.settings.current = { remember_me_days: 30, email_configured: true };
  stubs.sso.current = undefined;
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

function render(forgotten: ForgottenPasswordPlace = "server"): HTMLDivElement {
  const host = document.createElement("div");
  document.body.appendChild(host);
  container = host;
  root = createRoot(host);
  act(() =>
    root?.render(
      <MantineProvider env="test">
        <LoginForm forgotten={forgotten} />
      </MantineProvider>
    )
  );
  return host;
}

function checkbox(host: HTMLElement): HTMLInputElement | null {
  return host.querySelector<HTMLInputElement>('input[name="remember_me"]');
}

function submit(host: HTMLElement): Credentials {
  act(() => {
    defined(host.querySelector("form")).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  expect(stubs.login).toHaveBeenCalledTimes(1);
  return defined(stubs.login.mock.calls[0])[0];
}

describe("LoginForm: Remember me", () => {
  it("is off by default and signs in with session cookies", () => {
    const host = render();

    expect(defined(checkbox(host)).checked).toBe(false);
    expect(host.textContent).not.toContain("Stay signed in");
    expect(submit(host).remember_me).toBe(false);
  });

  it("asks for a long sign-in when ticked and says for how long", () => {
    const host = render();
    const box = defined(checkbox(host));

    act(() => box.click());

    expect(box.checked).toBe(true);
    expect(host.textContent).toContain(
      "Stay signed in on this browser for 30 days. Leave it off on a shared computer."
    );
    const hint = defined(box.getAttribute("aria-describedby"));
    expect(document.getElementById(hint)?.textContent).toContain("30 days");
    expect(submit(host).remember_me).toBe(true);
  });

  it("says day, not days, for one day", () => {
    stubs.settings.current = { remember_me_days: 1 };
    const host = render();

    act(() => defined(checkbox(host)).click());

    expect(host.textContent).toContain("for 1 day.");
  });

  it("is not offered when the server turns it off or does not know it", () => {
    for (const settings of [{ remember_me_days: 0, email_configured: true }, { email_configured: true }]) {
      stubs.settings.current = settings;
      stubs.login.mockReset();
      const host = render();

      expect(checkbox(host)).toBeNull();
      expect(host.textContent).toContain("Forgot password?");
      expect(submit(host)).not.toHaveProperty("remember_me");
      act(() => root?.unmount());
      host.remove();
    }
  });

  it("links to Forgot password? only when e-mail is configured", () => {
    stubs.settings.current = { remember_me_days: 30, email_configured: false };
    const host = render();

    expect(checkbox(host)).not.toBeNull();
    expect(host.textContent).not.toContain("Forgot password?");
  });

  it("offers neither while the settings load", () => {
    stubs.settings.current = undefined;
    const host = render();

    expect(checkbox(host)).toBeNull();
    expect(host.textContent).not.toContain("Forgot password?");
  });

  it("sits in the password form, above the single sign-on buttons", () => {
    stubs.sso.current = {
      enabled: true,
      label: "",
      providers: [{ id: "kc", name: "Keycloak", login_url: "/accounts/oidc/kc/login/" }],
    };
    const host = render();

    const form = defined(host.querySelector("form"));
    expect(form.contains(checkbox(host))).toBe(true);
    const sso = defined(host.querySelector('a[href="/accounts/oidc/kc/login/"]'));
    expect(form.contains(sso)).toBe(false);
  });
});

describe("LoginForm: links under the button", () => {
  it("offers sign-up as a link, not a second button, when sign-ups are open", () => {
    stubs.settings.current = { allow_registration: true };
    const host = render();

    const signup = defined(host.querySelector<HTMLAnchorElement>('a[href="/signup"]'));
    expect(signup.textContent).toBe("Sign up");
    expect(host.textContent).toContain("No account? Sign up");
    expect([...host.querySelectorAll("button")].some(button => button.textContent === "Sign up")).toBe(false);
  });

  it("leaves sign-up out when sign-ups are closed", () => {
    stubs.settings.current = { allow_registration: false, email_configured: true };
    const host = render();

    expect(host.querySelector('a[href="/signup"]')).toBeNull();
    expect(host.querySelector('a[href="/password-reset"]')).not.toBeNull();
  });
});

describe("LoginForm: a forgotten password", () => {
  const SENTENCES = {
    here: "Forgot your password? Choose a new one on this computer",
    other_device:
      "Forgot your password? The person who set up LibrePhotos can choose a new one on the computer where it runs.",
    server:
      "Forgot your password? The person who runs LibrePhotos can set a new one with the command manage.py changepassword.",
  } as const;

  it("is answered with what is true where the page is open", () => {
    stubs.settings.current = { email_configured: false };
    for (const place of ["here", "other_device", "server"] as const) {
      const host = render(place);
      expect(host.textContent).toContain(SENTENCES[place]);
      act(() => root?.unmount());
      host.remove();
    }
  });

  it("shows the command of a server with its guide", () => {
    stubs.settings.current = { email_configured: false };
    const guide = render("server").querySelector('a[href*="managing-users#change-admin-password"]');

    expect(guide?.textContent).toBe("Show how");
  });

  it("is answered by e-mail where that works, and on the own computer too", () => {
    expect(render("other_device").textContent).not.toContain("Forgot your password?");
    act(() => root?.unmount());
    const here = render("here");

    expect(here.textContent).toContain(SENTENCES.here);
    expect(here.querySelector('a[href="/password-reset"]')).not.toBeNull();
  });
});

describe("LoginForm: username", () => {
  it("sends the name as it was typed", () => {
    const host = render();
    const name = defined(host.querySelector<HTMLInputElement>('input[name="username"]'));
    act(() => {
      defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")).set?.call(name, "Carol");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(submit(host).username).toBe("Carol");
  });
});

describe("LoginForm: view-only demo", () => {
  it("offers one click into the demo account and says its password", () => {
    stubs.settings.current = { demo_site: true, demo_username: "demo", demo_password: "demo1234" };
    const host = render();

    expect(host.textContent).toContain("This is a view-only demo");
    expect(host.textContent).toContain("Sign in as demo with the password demo1234 to look around.");
    const button = defined(
      [...host.querySelectorAll("button")].find(element => element.textContent === "Sign in to the demo")
    );
    act(() => button.click());

    expect(stubs.login).toHaveBeenCalledWith({ username: "demo", password: "demo1234" });
  });

  it("shows nothing of the demo on a normal server", () => {
    const host = render();

    expect(host.textContent).not.toContain("Sign in to the demo");
  });
});
