import type { Installation, SetupStep, SetupStepResponse } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { browserTimeZone } from "../util/browserTimeZone";
import { defined } from "../util/defined.test-utils";
import { writeOpenKey } from "../util/storage";

type Created = { username: string };
type User = {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  scan_directory: string;
  has_password?: boolean;
  is_superuser?: boolean;
};

const stubs = vi.hoisted(() => ({
  component: undefined as React.ComponentType | undefined,
  signup:
    vi.fn<
      (
        variables: Record<string, string>,
        options: { onSuccess?: (created: Created) => void; onError?: (error: unknown) => void }
      ) => void
    >(),
  enter: vi.fn<(key: string, options: { onSuccess?: () => void; onError?: () => void }) => void>(),
  login: vi.fn<(variables: unknown, options: { onSuccess?: () => void }) => void>(),
  startScan: vi.fn<(variables: undefined, options: { onSuccess?: () => void }) => void>(),
  saveStep: vi.fn<(step: SetupStep | null, options: { onSuccess?: (answer: SetupStepResponse) => void }) => void>(),
  saveDirectory: vi.fn<(variables: unknown, options: { onSuccess?: () => void }) => void>(),
  navigate: vi.fn<(target: { to: string }) => Promise<void>>(),
  askUserAgain: vi.fn<() => Promise<{ data: User | undefined; isSuccess: boolean }>>(),
  isFirstTimeSetup: true,
  installation: "server" as Installation,
  opensWith: null as string | null,
  pendingStep: null as SetupStep | null,
  chooseFolder: undefined as ((folder: string) => void) | undefined,
  shownFolder: undefined as string | undefined,
  currentUser: undefined as User | undefined,
  userFailed: false,
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component?: React.ComponentType }) => {
    stubs.component = options.component;
    return { useSearch: () => ({}) };
  },
  Link: ({ children, to, hash }: { children: React.ReactNode; to: string; hash?: string }) => (
    <a href={hash ? `${to}#${hash}` : to}>{children}</a>
  ),
  Navigate: () => null,
  useNavigate: () => stubs.navigate,
}));
vi.mock("../api_client/auth", () => ({
  useIsAuthenticatedQuery: () => ({ data: false }),
  useIsFirstTimeSetupQuery: () => ({ data: stubs.isFirstTimeSetup, isLoading: false }),
  useInstallationQuery: () => ({ data: stubs.installation }),
  usePendingSetup: () => ({ step: stubs.pendingStep, isChecking: false }),
  useSaveSetupStepMutation: () => ({ mutate: stubs.saveStep, isPending: false }),
  useEnterOwnComputerMutation: () => ({ mutate: stubs.enter, isPending: false }),
  useLoginMutation: () => ({ mutate: stubs.login, isPending: false }),
  useSignUpMutation: () => ({ mutate: stubs.signup, isPending: false }),
}));
vi.mock("../api_client/server", async importOriginal => ({
  ...(await importOriginal<typeof import("../api_client/server")>()),
  useDesktopAppQuery: ({ enabled }: { enabled: boolean }) => ({
    data: enabled ? { opens_with: stubs.opensWith } : undefined,
  }),
}));
vi.mock("../api_client/jobs", () => ({
  useScanPhotosMutation: () => ({ mutate: stubs.startScan, isPending: false }),
}));
vi.mock("../api_client/settings", () => ({ useGetSettingsQuery: () => ({ data: undefined }) }));
vi.mock("../components/auth/SignIn", () => ({ SignIn: () => <p>the sign-in page</p> }));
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
vi.mock("../util/apiErrors", () => ({ reportSignupError: () => {}, reportUserSaveError: () => {} }));

const HEINZ: User = { id: 1, username: "heinz", first_name: "Heinz", last_name: "Müller", scan_directory: "" };

let root: ReturnType<typeof createRoot> | undefined;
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
  await import("./login");
}, 30_000);

beforeEach(() => {
  localStorage.clear();
  stubs.signup.mockReset();
  stubs.signup.mockImplementation((_variables, options) => {
    stubs.currentUser = HEINZ;
    options.onSuccess?.({ username: "heinz" });
  });
  sessionStorage.clear();
  stubs.enter.mockReset();
  stubs.enter.mockImplementation((_key, options) => options.onSuccess?.());
  stubs.login.mockReset();
  stubs.login.mockImplementation((_variables, options) => options.onSuccess?.());
  stubs.saveDirectory.mockReset();
  stubs.saveDirectory.mockImplementation((_variables, options) => options.onSuccess?.());
  stubs.startScan.mockReset();
  stubs.startScan.mockImplementation((_variables, options) => options.onSuccess?.());
  stubs.saveStep.mockReset();
  stubs.saveStep.mockImplementation((step, options) => options.onSuccess?.({ next_step: step }));
  stubs.askUserAgain.mockReset();
  stubs.askUserAgain.mockImplementation(async () => ({ data: stubs.currentUser, isSuccess: true }));
  stubs.navigate.mockReset();
  stubs.navigate.mockResolvedValue();
  stubs.isFirstTimeSetup = true;
  stubs.installation = "server";
  stubs.opensWith = null;
  stubs.pendingStep = null;
  stubs.currentUser = undefined;
  stubs.userFailed = false;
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

const buttons = () => [...container.querySelectorAll("button")];
const button = (label: string) => defined(buttons().find(each => each.textContent === label));
const press = (label: string) => act(async () => button(label).click());
const shows = (text: string) => expect(container.textContent).toContain(text);
const showsNot = (text: string) => expect(container.textContent).not.toContain(text);

async function chooseGoal(label: string) {
  const card = defined(
    [...container.querySelectorAll<HTMLElement>('[role="radio"]')].find(each => each.textContent?.includes(label))
  );
  await act(async () => card.click());
}

async function type(values: Record<string, string>) {
  await act(async () => {
    Object.entries(values).forEach(([name, value]) => {
      const input = defined(container.querySelector<HTMLInputElement>(`input[name="${name}"]`));
      defined(defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")).set).call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });
}

async function answerName(values: Record<string, string> = { name: "Heinz Müller", password: "strandhund" }) {
  await type(values);
  const form = defined(container.querySelector("form"));
  await act(async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

async function reachFolder() {
  await renderSetup();
  await press("Continue");
  await answerName();
}

describe("the questions", () => {
  it("are three, with one answer each", async () => {
    await renderSetup();
    shows("Question 1 of 3");
    shows("What would you like to do with your photos?");
    await press("Continue");
    shows("Question 2 of 3");
    shows("What is your name?");
    expect([...container.querySelectorAll("input")].map(input => input.name)).toEqual(["name", "password"]);
    await answerName();
    shows("Question 3 of 3");
    shows("Where are your photos?");
    await act(async () => defined(stubs.chooseFolder)("E:\\Fotos"));
    await press("Continue");
    showsNot("Question");
    shows("LibrePhotos is reading your photos");
  });

  it("go back to the first one, with the answer kept", async () => {
    await renderSetup();
    await chooseGoal("my family");
    await press("Continue");
    shows("It is only for you. The others get their own.");
    await press("Back");

    expect(container.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toContain("my family");
  });

  it("keep the name and the password on the way back", async () => {
    await renderSetup();
    await press("Continue");
    await type({ name: "Heinz Müller", password: "strandhund" });
    await press("Back");
    await press("Continue");

    expect([...container.querySelectorAll("input")].map(input => input.value)).toEqual(["Heinz Müller", "strandhund"]);
  });

  it("move the focus to the new question, and to none when the page opens", async () => {
    await renderSetup();
    expect(document.activeElement).toBe(document.body);
    const focused = () => document.activeElement?.textContent;
    await press("Continue");
    expect(focused()).toBe("What is your name?");
    await answerName();
    expect(focused()).toBe("Where are your photos?");
    await press("Continue without a folder");
    expect(focused()).toBe("LibrePhotos is ready");
  });

  it("speak of this computer only in the desktop program on that computer", async () => {
    await renderSetup();
    showsNot("this computer");
    await act(async () => defined(root).unmount());
    stubs.installation = "windows_installed";
    await renderSetup();

    shows("LibrePhotos runs on this computer.");
  });
});

describe("the name", () => {
  beforeEach(async () => {
    await renderSetup();
    await press("Continue");
  });

  it("goes to the server as typed, which makes the username", async () => {
    await answerName({ name: "  Heinz  Peter Müller ", password: "strandhund" });

    expect(stubs.signup).toHaveBeenCalledWith(
      { first_name: "Heinz Peter", last_name: "Müller", password: "strandhund", default_timezone: browserTimeZone() },
      expect.anything()
    );
    expect(stubs.login).toHaveBeenCalledWith(
      { username: "heinz", password: "strandhund", remember_me: true },
      expect.anything()
    );
  });

  it("may be one word", async () => {
    await answerName({ name: "Heinz", password: "strandhund" });

    expect(stubs.signup).toHaveBeenCalledWith(
      { first_name: "Heinz", last_name: "", password: "strandhund", default_timezone: browserTimeZone() },
      expect.anything()
    );
  });

  it("and the password have to be there", async () => {
    await answerName({ name: "  ", password: "ab" });

    expect(stubs.signup).not.toHaveBeenCalled();
    shows("Type your name.");
    shows("Use at least 3 characters.");
  });

  it("is not signed up twice when the sign-in after it failed", async () => {
    stubs.login.mockImplementation(() => {});
    await answerName();
    shows("Your name and password are saved, but signing in did not work. Try again.");

    stubs.login.mockImplementation((_variables, options) => options.onSuccess?.());
    await answerName({ password: "strandhund" });

    expect(stubs.signup).toHaveBeenCalledTimes(1);
    expect(stubs.login).toHaveBeenCalledTimes(2);
    shows("Where are your photos?");
  });

  it("leads to the sign-in page when another tab was first", async () => {
    const { ApiError } = await import("../api_client/api");
    stubs.signup.mockImplementation((_variables, options) =>
      options.onError?.(new ApiError("refused", 403, null, "/user/", { errors: [{ code: "setup_done" }] }))
    );
    await answerName();

    shows("the sign-in page");
  });
});

describe("without a password", () => {
  beforeEach(() => {
    stubs.installation = "windows_installed";
    writeOpenKey("a.good.key");
  });

  async function reachName(goal = "Find my photos") {
    await renderSetup();
    await chooseGoal(goal);
    await press("Continue");
  }

  it("only the name is asked, and the end says so", async () => {
    stubs.signup.mockImplementation((_variables, options) => {
      stubs.currentUser = { ...HEINZ, has_password: false };
      options.onSuccess?.({ username: "heinz" });
    });
    await reachName();
    shows("LibrePhotos opens your photos on this computer without a password.");
    shows("Anyone who uses your account on this computer can see your photos.");
    shows("Give other people their own account in Windows.");
    expect([...container.querySelectorAll("input")].map(input => input.name)).toEqual(["name"]);
    await answerName({ name: "Heinz Müller" });

    expect(stubs.signup).toHaveBeenCalledWith(
      { first_name: "Heinz", last_name: "Müller", open_key: "a.good.key", default_timezone: browserTimeZone() },
      expect.anything()
    );
    expect(stubs.enter).toHaveBeenCalledWith("a.good.key", expect.anything());
    expect(stubs.login).not.toHaveBeenCalled();
    await press("Continue without a folder");
    shows("You need no password on this computer.");
    showsNot("You also need your password.");
  });

  async function answerAsking() {
    await reachName();
    await press("Let Windows ask who I am each time");
    shows("LibrePhotos opens your photos once your computer knows that it is you.");
    shows("Windows asks for your PIN or password when LibrePhotos was closed for 15 minutes");
    await answerName({ name: "Heinz Müller" });
  }

  async function refuseWith(code: string) {
    const { ApiError } = await import("../api_client/api");
    stubs.signup.mockImplementation((_variables, options) =>
      options.onError?.(new ApiError("refused", 409, null, "/user/", { errors: [{ code }] }))
    );
  }

  it("Windows can ask who it is each time", async () => {
    await answerAsking();

    expect(stubs.signup).toHaveBeenCalledWith(
      {
        first_name: "Heinz",
        last_name: "Müller",
        open_key: "a.good.key",
        ask_each_time: true,
        default_timezone: browserTimeZone(),
      },
      expect.anything()
    );
    expect(stubs.enter).toHaveBeenCalledWith("a.good.key", expect.anything());
    shows("Where are your photos?");
  });

  it("a question nobody confirmed can be asked again or left out", async () => {
    await refuseWith("not_confirmed");
    await answerAsking();

    expect(stubs.enter).not.toHaveBeenCalled();
    shows("What is your name?");
    await press("Do not ask me");
    shows("Anyone who uses your account on this computer can see your photos.");
  });

  it("a computer that cannot ask offers a password", async () => {
    await refuseWith("cannot_ask");
    await answerAsking();
    shows("This computer cannot ask who you are");
    stubs.signup.mockImplementation((_variables, options) => options.onSuccess?.({ username: "heinz" }));
    await answerName();

    expect(stubs.signup).toHaveBeenLastCalledWith(
      { first_name: "Heinz", last_name: "Müller", password: "strandhund", default_timezone: browserTimeZone() },
      expect.anything()
    );
  });

  it("is not for the phone and the family", async () => {
    await reachName("on my phone");
    expect(container.querySelector('input[name="password"]')).not.toBeNull();
    showsNot("I do not want a password");
    await press("Back");
    await chooseGoal("my family");
    await press("Continue");

    expect(container.querySelector('input[name="password"]')).not.toBeNull();
  });

  it("is not for a page the program did not open, and not for a server", async () => {
    sessionStorage.clear();
    await reachName();
    expect(container.querySelector('input[name="password"]')).not.toBeNull();
    await act(async () => defined(root).unmount());
    writeOpenKey("a.good.key");
    stubs.installation = "server";
    stubs.opensWith = null;
    await reachName();

    expect(container.querySelector('input[name="password"]')).not.toBeNull();
  });

  it("a key that is too old asks for a password and keeps the name", async () => {
    const { ApiError } = await import("../api_client/api");
    stubs.signup.mockImplementation((_variables, options) =>
      options.onError?.(new ApiError("refused", 400, null, "/user/", { errors: [{ code: "password_needed" }] }))
    );
    await reachName();
    await answerName({ name: "Heinz Müller" });

    shows("This window is too old to go on without a password.");
    expect([...container.querySelectorAll("input")].map(input => input.value)).toEqual(["Heinz Müller", ""]);
    showsNot("I do not want a password");
  });

  it("leads to the sign-in page when the key was refused after the account was made", async () => {
    stubs.enter.mockImplementation((_key, options) => options.onError?.());
    await reachName();
    await answerName({ name: "Heinz Müller" });

    shows("the sign-in page");
  });
});

describe("the folder", () => {
  const ASKS_FOR_OTHERS = "Will others use LibrePhotos too?";

  it("is for one person on a server, whatever the goal", async () => {
    await reachFolder();

    shows(ASKS_FOR_OTHERS);
  });

  it("says nothing about others on your own computer", async () => {
    stubs.installation = "macos";
    await reachFolder();

    shows("Where are your photos?");
    showsNot(ASKS_FOR_OTHERS);
  });

  it("is saved and read before the setup ends", async () => {
    const order: string[] = [];
    stubs.saveDirectory.mockImplementation((_variables, options) => {
      order.push("folder");
      options.onSuccess?.();
    });
    stubs.startScan.mockImplementation((_variables, options) => {
      order.push("scan");
      options.onSuccess?.();
    });
    stubs.saveStep.mockImplementation((step, options) => {
      order.push("done");
      options.onSuccess?.({ next_step: step });
    });
    await reachFolder();
    await act(async () => defined(stubs.chooseFolder)("E:\\Fotos"));
    await press("Continue");

    expect(stubs.saveDirectory).toHaveBeenCalledWith({ id: 1, scan_directory: "E:\\Fotos" }, expect.anything());
    expect(order).toEqual(["folder", "scan", "done"]);
  });

  it("stays asked when reading could not start", async () => {
    stubs.startScan.mockImplementation(() => {});
    await reachFolder();
    await act(async () => defined(stubs.chooseFolder)("E:\\Fotos"));
    await press("Continue");

    expect(stubs.saveStep).not.toHaveBeenCalled();
    shows("Where are your photos?");
  });

  it("can wait", async () => {
    await reachFolder();
    await press("Continue without a folder");

    expect(stubs.saveDirectory).not.toHaveBeenCalled();
    expect(stubs.startScan).not.toHaveBeenCalled();
    expect(stubs.saveStep).toHaveBeenCalledWith(null, expect.anything());
    shows("Choose the folder with your photos on the next page.");
  });

  it("cannot wait once another tab has saved one", async () => {
    await reachFolder();
    stubs.currentUser = { ...HEINZ, scan_directory: "E:\\Fotos" };
    await press("Continue without a folder");

    expect(stubs.saveStep).not.toHaveBeenCalled();
    shows("Where are your photos?");
  });
});

describe("the folder of one person in a family", () => {
  it("is only for them", async () => {
    await renderSetup();
    await chooseGoal("my family");
    await press("Continue");
    await answerName();

    shows("Choose a folder that is only for you. The others get their own.");
  });
});

describe("the end", () => {
  async function reachEnd(goal: string, installation: Installation) {
    stubs.installation = installation;
    await renderSetup();
    await chooseGoal(goal);
    await press("Continue");
    await answerName();
    await press("Continue without a folder");
  }
  const links = () => [...container.querySelectorAll("a")].map(link => link.getAttribute("href"));

  it("says how to sign in and how to open LibrePhotos again", async () => {
    await reachEnd("Find my photos", "windows_installed");

    shows("Your name is Heinz Müller. Typing heinz works too.");
    shows("Open the Start menu, type LibrePhotos and press Enter.");
    showsNot("On your phone and other devices");
    showsNot("Admin area");
    await press("Open LibrePhotos");
    expect(stubs.navigate).toHaveBeenCalledWith({ to: "/" });
  });

  it.each([
    ["windows_zip", "Double-click librephotos.exe again."],
    ["macos", "Open the Applications folder and double-click LibrePhotos Server."],
    ["linux", "Click LibrePhotos in your app menu."],
    ["server", `Open ${window.location.origin} in your browser.`],
  ] as const)("knows how %s is opened", async (installation, text) => {
    await reachEnd("Find my photos", installation);
    shows(text);
  });

  it("names the icon on the desktop when there is one", async () => {
    stubs.opensWith = "desktop_icon";
    stubs.signup.mockImplementation((_variables, options) => {
      stubs.currentUser = { ...HEINZ, is_superuser: true };
      options.onSuccess?.({ username: "heinz" });
    });
    await reachEnd("Find my photos", "windows_installed");

    shows("Double-click the LibrePhotos icon on your desktop. That also works when LibrePhotos is already open.");
    showsNot("Open the Start menu");
  });

  it("has a hint about the phone for the one who wants it", async () => {
    await reachEnd("on my phone", "macos");

    shows("For now, LibrePhotos only opens on this computer.");
    expect(links()).toEqual(["/devices"]);
  });

  it("has a hint about accounts for a family, and the settings of a server", async () => {
    await reachEnd("my family", "server");

    expect(links()).toEqual(["/admin#admin-users", "/admin"]);
  });
});

describe("a setup that was interrupted", () => {
  beforeEach(() => {
    stubs.isFirstTimeSetup = false;
    stubs.pendingStep = "library";
    stubs.currentUser = { ...HEINZ, scan_directory: "/photos" };
  });

  it("goes on at the folder that was saved before", async () => {
    await renderSetup();
    shows("Question 3 of 3");
    expect(stubs.shownFolder).toBe("/photos");
    await press("Continue");

    expect(stubs.startScan).toHaveBeenCalledTimes(1);
    expect(stubs.saveStep).toHaveBeenCalledWith(null, expect.anything());
  });

  it("does not end without reading a folder that was saved before", async () => {
    await renderSetup();
    await act(async () => defined(stubs.chooseFolder)(""));

    expect(button("Continue").disabled).toBe(true);
    expect(buttons().map(each => each.textContent)).not.toContain("Continue without a folder");
  });

  it("does not end before it knows the saved folder", async () => {
    stubs.currentUser = undefined;
    await renderSetup();

    expect(button("Continue without a folder").disabled).toBe(true);
  });

  it("asks again for the saved folder when that failed", async () => {
    stubs.currentUser = undefined;
    stubs.userFailed = true;
    await renderSetup();
    await press(i18n.t("errorstate.retry"));

    expect(stubs.askUserAgain).toHaveBeenCalledTimes(1);
  });
});
