/**
 * The first-run setup creates the admin account on /login. Its form refuses an invalid e-mail
 * address and passwords that differ before anything is sent.
 *
 * The leading "-" keeps the TanStack router plugin from treating this file as a route.
 */
import type { SetupStep, SetupStepResponse } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { defined } from "../util/defined.test-utils";

const stubs = vi.hoisted(() => ({
  component: undefined as React.ComponentType | undefined,
  signup: vi.fn<(variables: Record<string, string>, options: { onSuccess?: () => void }) => void>(),
  login: vi.fn<(variables: unknown, options: { onSuccess?: () => void }) => void>(),
  updateSettings: vi.fn<(variables: unknown) => Promise<unknown>>(),
  siteSettings: { allow_registration: false, allow_upload: false, email_configured: false },
  startScan: vi.fn<(variables: undefined, options: { onSettled?: () => void }) => void>(),
  saveStep: vi.fn<(step: SetupStep | null, options: { onSuccess?: (answer: SetupStepResponse) => void }) => void>(),
  navigate: vi.fn<(target: { to: string }) => Promise<void>>(),
  isFirstTimeSetup: true,
  pendingStep: null as SetupStep | null,
  chooseFolder: undefined as ((folder: string) => void) | undefined,
  shownFolder: undefined as string | undefined,
  currentUser: undefined as { id: number; scan_directory?: string } | undefined,
  userFailed: false,
  askUserAgain: vi.fn<() => Promise<void>>(),
  saveDirectory: vi.fn<(variables: unknown, options: { onSuccess?: () => void }) => void>(),
  workersDone: vi.fn<() => void>(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component?: React.ComponentType }) => {
    stubs.component = options.component;
    return { useSearch: () => ({}) };
  },
  Navigate: () => null,
  useNavigate: () => stubs.navigate,
}));
vi.mock("@tanstack/react-query", async importOriginal => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: () => {} }),
}));
vi.mock("../api_client/auth", () => ({
  useIsAuthenticatedQuery: () => ({ data: false }),
  useIsFirstTimeSetupQuery: () => ({ data: stubs.isFirstTimeSetup, isLoading: false }),
  usePendingSetup: () => ({ step: stubs.pendingStep, isChecking: false }),
  useSaveSetupStepMutation: () => ({ mutate: stubs.saveStep, isPending: false }),
  useLoginMutation: () => ({ mutate: stubs.login, isPending: false }),
  useSignUpMutation: () => ({ mutate: stubs.signup, isPending: false }),
  useSsoConfigQuery: () => ({ data: { enabled: false, providers: [] } }),
}));
vi.mock("../api_client/jobs", () => ({
  useScanPhotosMutation: () => ({ mutate: stubs.startScan, isPending: false }),
}));
vi.mock("../api_client/settings", () => ({
  useGetSettingsQuery: () => ({ data: stubs.siteSettings }),
}));
vi.mock("../api_client/settings/hooks/useUpdateSettingsMutation", () => ({
  useUpdateSettingsMutation: () => ({ mutateAsync: stubs.updateSettings, isPending: false }),
}));
vi.mock("../api_client/user/hooks", () => ({
  useCurrentUserSelfDetailsQuery: () => ({
    data: stubs.currentUser,
    isError: stubs.userFailed,
    isFetching: false,
    refetch: stubs.askUserAgain,
  }),
  useUpdateUserScanDirectoryMutation: () => ({ mutate: stubs.saveDirectory, isPending: false }),
}));
vi.mock("../components/setup/DirectoryPicker", () => ({
  DirectoryPicker: ({ value, onChange }: { value: string; onChange: (folder: string) => void }) => {
    stubs.shownFolder = value;
    stubs.chooseFolder = onChange;
    return null;
  },
}));
// Its own test covers the step; here it is one button that moves on, as Off does.
vi.mock("../components/setup/SetupErrorReportingStep", () => ({
  SetupErrorReportingStep: ({ onDone }: { onDone: () => void }) => (
    <button type="button" onClick={onDone}>
      error-reporting-off
    </button>
  ),
}));
vi.mock("../components/setup/SetupWorkersStep", () => ({
  SetupWorkersStep: ({ onDone, busy }: { onDone: () => void; busy: boolean }) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        stubs.workersDone();
        onDone();
      }}
    >
      workers-continue
    </button>
  ),
}));
vi.mock("../util/apiErrors", () => ({ reportSignupError: () => {}, reportUserSaveError: () => {} }));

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
  await import("./login");
}, 30_000);

beforeEach(() => {
  stubs.signup.mockReset();
  stubs.login.mockReset();
  stubs.updateSettings.mockReset();
  stubs.saveDirectory.mockReset();
  stubs.workersDone.mockReset();
  stubs.userFailed = false;
  stubs.askUserAgain.mockReset();
  stubs.askUserAgain.mockResolvedValue();
  stubs.startScan.mockReset();
  stubs.startScan.mockImplementation((_variables, options) => options.onSettled?.());
  stubs.saveStep.mockReset();
  stubs.saveStep.mockImplementation((step, options) => options.onSuccess?.({ next_step: step }));
  stubs.navigate.mockReset();
  stubs.navigate.mockResolvedValue();
  stubs.isFirstTimeSetup = true;
  stubs.pendingStep = null;
  stubs.currentUser = undefined;
  stubs.siteSettings = { allow_registration: false, allow_upload: false, email_configured: false };
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  container?.remove();
});

async function renderSetup() {
  const Login = stubs.component;
  if (!Login) {
    throw new Error("the route module did not register its component");
  }
  container = document.createElement("div");
  document.body.appendChild(container);
  const mounted = createRoot(container);
  root = mounted;
  await act(async () => {
    mounted.render(
      <MantineProvider env="test">
        <Login />
      </MantineProvider>
    );
  });
}

/** Renders the mounted wizard again, as a fetch of the settings would. */
async function rerenderSetup() {
  const Login = defined(stubs.component);
  await act(async () => {
    defined(root).render(
      <MantineProvider env="test">
        <Login />
      </MantineProvider>
    );
  });
}

const ADMIN: Record<string, string> = {
  username: "Admin",
  email: "admin@example.com",
  firstname: "Ada",
  lastname: "Lovelace",
  password: "analytical",
  passwordConfirm: "analytical",
};

async function fillAndSubmit(values: Record<string, string>) {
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

describe("the first-run setup form", () => {
  it("creates the admin account", async () => {
    await renderSetup();
    await fillAndSubmit(ADMIN);

    expect(stubs.signup).toHaveBeenCalledWith(
      {
        email: "admin@example.com",
        first_name: "Ada",
        last_name: "Lovelace",
        username: "admin",
        password: "analytical",
      },
      expect.anything()
    );
  });

  it("signs in again, not up, when the sign-in after the sign-up failed", async () => {
    stubs.signup.mockImplementation((_variables, options) => options.onSuccess?.());
    await renderSetup();
    await fillAndSubmit(ADMIN);
    expect(stubs.login).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain(i18n.t("login.setupsigninagain"));

    stubs.login.mockImplementation((_variables, options) => options.onSuccess?.());
    await fillAndSubmit(ADMIN);

    expect(stubs.signup).toHaveBeenCalledTimes(1);
    expect(stubs.login).toHaveBeenCalledTimes(2);
    expect(stubs.login).toHaveBeenLastCalledWith({ username: "admin", password: "analytical" }, expect.anything());
    expect(container.textContent).toContain(i18n.t("sitesettings.headerupload"));
  });

  it("refuses an invalid address and passwords that differ", async () => {
    await renderSetup();
    await fillAndSubmit({ ...ADMIN, email: "admin@", passwordConfirm: "analytic" });

    expect(stubs.signup).not.toHaveBeenCalled();
    expect(container.textContent).toContain(i18n.t("modaluseredit.errorinvalidemail"));
    expect(container.textContent).toContain(i18n.t("settings.password.errormustmatch"));
  });

  // #695: the hand-written pattern refused these (upper-case TLD, one-letter label, two hyphens).
  it.each(["John@Example.COM", "a@b.co", "x@my-long-domain.example.org"])("accepts %s", async email => {
    await renderSetup();
    await fillAndSubmit({ ...ADMIN, email });

    expect(stubs.signup).toHaveBeenCalledWith(expect.objectContaining({ email }), expect.anything());
  });
});

// #2224: step 2 moved on to the scan directory even when saving the site settings failed, so a
// refused allow_upload / allow_registration was skipped without a word. The QueryClient toasts
// the failure; the wizard has to stay on the step so the admin can try again.
describe("the site settings step of the first-run setup", () => {
  async function reachSiteSettingsStep() {
    stubs.signup.mockImplementation((_variables, options) => options.onSuccess?.());
    stubs.login.mockImplementation((_variables, options) => options.onSuccess?.());
    await renderSetup();
    await fillAndSubmit(ADMIN);
  }

  const button = (label: string) =>
    defined([...container.querySelectorAll("button")].find(b => b.textContent === label));
  const uploadSwitch = () => {
    const label = defined(
      [...container.querySelectorAll("label")].find(l => l.textContent === i18n.t("sitesettings.headerupload"))
    );
    return defined(container.querySelector<HTMLInputElement>(`#${CSS.escape(label.htmlFor)}`));
  };

  it("stays on the step when saving fails", async () => {
    stubs.updateSettings.mockRejectedValue(new Error("refused"));
    await reachSiteSettingsStep();

    await act(async () => uploadSwitch().click());
    await act(async () => button(i18n.t("continue")).click());

    expect(stubs.updateSettings).toHaveBeenCalledWith({ allow_upload: true, allow_registration: false });
    // Still the site settings step: its switches are there, the directory step is not.
    expect(uploadSwitch().checked).toBe(true);
    expect(button(i18n.t("continue"))).toBeDefined();
    expect(stubs.saveStep).not.toHaveBeenCalled();
  });

  it("keeps a flipped switch when the settings are fetched again", async () => {
    await reachSiteSettingsStep();
    await act(async () => uploadSwitch().click());

    // A window focus reads the settings again: a new object with the same values.
    stubs.siteSettings = { ...stubs.siteSettings };
    await rerenderSetup();

    expect(uploadSwitch().checked).toBe(true);
  });

  it("moves on once the save went through, to error reporting and then the library", async () => {
    stubs.updateSettings.mockResolvedValue({});
    await reachSiteSettingsStep();

    await act(async () => uploadSwitch().click());
    await act(async () => button(i18n.t("continue")).click());

    expect(container.textContent).toContain(i18n.t("errorreports.setup_description"));
    await act(async () => button("error-reporting-off").click());
    expect(container.textContent).toContain(i18n.t("login.setupdatadirectory"));
    expect(stubs.saveStep.mock.calls.map(([step]) => step)).toEqual(["errors", "library"]);
  });

  it("asks how hard to work after the library, then ends the setup", async () => {
    stubs.updateSettings.mockResolvedValue({});
    stubs.currentUser = { id: 1 };
    stubs.saveDirectory.mockImplementation((_variables, options) => options.onSuccess?.());
    await reachSiteSettingsStep();
    await act(async () => button(i18n.t("continue")).click());
    await act(async () => button("error-reporting-off").click());

    await act(async () => defined(stubs.chooseFolder)("/photos"));
    await act(async () => button(i18n.t("save")).click());

    expect(stubs.saveDirectory).toHaveBeenCalledWith({ id: 1, scan_directory: "/photos" }, expect.anything());
    expect(container.textContent).toContain(i18n.t("login.setupworkers"));
    await act(async () => button("workers-continue").click());
    expect(stubs.workersDone).toHaveBeenCalledTimes(1);
    expect(stubs.startScan).toHaveBeenCalledTimes(1);
    expect(stubs.saveStep).toHaveBeenLastCalledWith(null, expect.anything());
    expect(stubs.navigate).toHaveBeenCalledWith({ to: "/" });
  });
});

describe("the user name of the first account", () => {
  it("marks the field when the name has a space", async () => {
    await renderSetup();
    await fillAndSubmit({ ...ADMIN, username: "Heinz Müller" });

    expect(stubs.signup).not.toHaveBeenCalled();
    const input = defined(container.querySelector<HTMLInputElement>('input[name="username"]'));
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(container.textContent).toContain(i18n.t("login.errorusernamecharacters"));
  });

  it.each(["heinz.müller", "Heinz_Müller-1948", "heinz+fotos@example.com", "Ｈｅｉｎｚ"])(
    "accepts %s, as the server does",
    async username => {
      await renderSetup();
      await fillAndSubmit({ ...ADMIN, username });

      expect(stubs.signup).toHaveBeenCalledTimes(1);
    }
  );
});

describe("the folder step", () => {
  const buttons = () => [...container.querySelectorAll("button")].map(each => each.textContent);

  beforeEach(() => {
    stubs.isFirstTimeSetup = false;
    stubs.pendingStep = "library";
    stubs.currentUser = { id: 1, scan_directory: "" };
  });

  it("has one button, which goes on without a folder and sends none", async () => {
    await renderSetup();
    const label = i18n.t("login.setupwithoutfolder");
    expect(buttons().filter(text => text === label || text === i18n.t("skip"))).toEqual([label]);

    await act(async () =>
      defined([...container.querySelectorAll("button")].find(b => b.textContent === label)).click()
    );

    expect(stubs.saveDirectory).not.toHaveBeenCalled();
    expect(stubs.startScan).not.toHaveBeenCalled();
    expect(stubs.saveStep).toHaveBeenCalledWith(null, expect.anything());
    expect(stubs.navigate).toHaveBeenCalledWith({ to: "/" });
  });

  it("saves a chosen folder with the same button", async () => {
    await renderSetup();
    await act(async () => defined(stubs.chooseFolder)("E:\\Fotos"));

    expect(buttons()).toContain(i18n.t("save"));
    expect(buttons()).not.toContain(i18n.t("login.setupwithoutfolder"));
  });
});

describe("a setup that was interrupted", () => {
  beforeEach(() => {
    stubs.isFirstTimeSetup = false;
    stubs.currentUser = { id: 1, scan_directory: "/photos" };
  });

  it.each([
    ["settings", "login.setupsitesettings"],
    ["errors", "errorreports.setup_description"],
    ["library", "login.setupdatadirectory"],
    ["workers", "login.setupworkers"],
  ] as const)("goes on at the %s step", async (step, description) => {
    stubs.pendingStep = step;
    await renderSetup();

    expect(container.textContent).toContain(i18n.t(description));
  });

  it("shows the folder that was saved before", async () => {
    stubs.pendingStep = "library";
    await renderSetup();

    expect(stubs.shownFolder).toBe("/photos");
  });

  it("reads the saved folder when the last step ends it", async () => {
    stubs.pendingStep = "workers";
    await renderSetup();
    await act(async () =>
      defined([...container.querySelectorAll("button")].find(b => b.textContent === "workers-continue")).click()
    );

    expect(stubs.workersDone).toHaveBeenCalledTimes(1);
    expect(stubs.startScan).toHaveBeenCalledTimes(1);
  });

  it("does not end before it knows the saved folder", async () => {
    stubs.pendingStep = "workers";
    stubs.currentUser = undefined;
    await renderSetup();
    const button = defined([...container.querySelectorAll("button")].find(b => b.textContent === "workers-continue"));
    await act(async () => button.click());

    expect(button.disabled).toBe(true);
    expect(stubs.saveStep).not.toHaveBeenCalled();
  });

  it("asks again for the saved folder when that failed", async () => {
    stubs.pendingStep = "workers";
    stubs.currentUser = undefined;
    stubs.userFailed = true;
    await renderSetup();
    const find = (label: string) => [...container.querySelectorAll("button")].find(b => b.textContent === label);
    expect(find("workers-continue")).toBeUndefined();
    await act(async () => defined(find(i18n.t("errorstate.retry"))).click());

    expect(stubs.askUserAgain).toHaveBeenCalledTimes(1);
  });

  it("opens the app when another tab has finished it", async () => {
    stubs.pendingStep = "errors";
    stubs.saveStep.mockImplementation((_step, options) => options.onSuccess?.({ next_step: null }));
    await renderSetup();
    await act(async () =>
      defined([...container.querySelectorAll("button")].find(b => b.textContent === "error-reporting-off")).click()
    );

    expect(stubs.navigate).toHaveBeenCalledWith({ to: "/" });
  });
});
