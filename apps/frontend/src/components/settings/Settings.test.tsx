import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { Settings } from "./Settings";

type Follow = (event: { toLocation: { hash: string } }) => void;

const mocks = vi.hoisted(() => ({
  user: {} as Record<string, unknown>,
  defaults: undefined as Record<string, unknown> | undefined,
  hash: "",
  showsSharing: true,
  followers: new Set<Follow>(),
  save: vi.fn<(user: unknown) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => async () => {},
  useRouter: () => ({
    latestLocation: { hash: mocks.hash },
    subscribe: (_event: string, follow: Follow) => {
      mocks.followers.add(follow);
      return () => mocks.followers.delete(follow);
    },
  }),
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("../../api_client/auth", () => ({
  useAccessToken: () => ({ data: { access: { user_id: 1 } } }),
}));
vi.mock("../../api_client/settings", () => ({
  useFetchTimezonesQuery: () => ({ data: ["UTC"] }),
}));
vi.mock("../../api_client/settings/hooks/useUserSettingDefaultsQuery", () => ({
  useUserSettingDefaultsQuery: () => ({ data: mocks.defaults }),
}));
vi.mock("../sharing/useShowsSharing", () => ({ useShowsSharing: () => mocks.showsSharing }));
vi.mock("./PhotoFolderRow", () => ({ PhotoFolderRow: () => null }));
vi.mock("../../api_client/user/hooks", () => ({
  useFetchUserSelfDetailsQuery: () => ({ data: mocks.user }),
  useUpdateUserMutation: () => ({ mutateAsync: mocks.save, isPending: false }),
  useRefreshUserSelfDetails: () => () => Promise.resolve(),
}));
vi.mock("./ConfigBurstDetection", () => ({ ConfigBurstDetection: () => null }));
vi.mock("./ConfigDateTime", () => ({ ConfigDateTime: () => null }));
vi.mock("./WriteExistingEditsRow", () => ({ WriteExistingEditsRow: () => null }));
vi.mock("./RightsDefaultCard", () => ({ RightsDefaultCard: () => null }));
vi.mock("./SaveChangesDialog", () => ({ SaveChangesDialog: () => null }));

beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  HTMLElement.prototype.scrollIntoView = () => {};
  // The assertions read the English labels.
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
  // jsdom has no ResizeObserver, Mantine's ScrollArea needs it
  globalThis.ResizeObserver = class ResizeObserverStub implements ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(async () => {
  mocks.save.mockReset();
  mocks.defaults = undefined;
  mocks.hash = "";
  mocks.showsSharing = true;
  mocks.user = {
    id: 1,
    username: "admin",
    email: "admin@example.com",
    confidence: 0.1,
    confidence_person: 0.9,
    confidence_unknown_face: 0.5,
    min_cluster_size: 0,
    min_samples: 1,
    cluster_selection_epsilon: 0.1,
    save_face_tags_to_disk: false,
    llm_settings: {},
    default_timezone: "UTC",
    default_timeline_filter: {},
    rating_mode: "favorite",
    favorite_min_rating: 4,
  };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await renderPage();
});

const queryClient = new QueryClient();

/** Renders the page again in place, as a fetch of the profile would. */
async function renderPage() {
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <MantineProvider>
          <Settings />
        </MantineProvider>
      </QueryClientProvider>
    );
  });
}

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});

const part = (area: string) => {
  const toggle = document.getElementById(area)?.querySelector<HTMLButtonElement>("button[aria-expanded]");
  if (!toggle) throw new Error(`no Advanced part in ${area}`);
  return toggle;
};
const open = (area: string) => act(async () => part(area).click());
const reopenPage = async (hash: string) => {
  await act(async () => root.unmount());
  root = createRoot(container);
  mocks.hash = hash;
  await renderPage();
};

const followLink = (hash: string) =>
  act(async () => {
    for (const follow of mocks.followers) follow({ toLocation: { hash } });
  });

const AREAS = ["settings-interface", "settings-account", "settings-photos", "settings-recognition", "settings-sharing"];
const ADVANCED: Record<string, string[]> = {
  "settings-photos": [
    "settings-metadata",
    "settings-datetime",
    "settings-burst",
    "settings-duplicates",
    "settings-experimental",
  ],
  "settings-recognition": ["settings-scan", "settings-faces", "settings-captions"],
  "settings-sharing": ["settings-links"],
};

describe("Settings areas", () => {
  it("shows five areas, each with an anchor and an entry in the section navigation", () => {
    for (const id of AREAS) expect(document.getElementById(id)?.tagName, id).toBe("SECTION");
    const toc = container.querySelector('nav[aria-label="On this page"]');
    expect([...(toc?.querySelectorAll("a") ?? [])].map(link => link.getAttribute("href"))).toEqual(
      AREAS.map(id => `#${id}`)
    );
  });

  it("opens the advanced part again when the same link is followed again", async () => {
    await followLink("settings-duplicates");
    expect(part("settings-photos").getAttribute("aria-expanded")).toBe("true");
    expect(part("settings-sharing").getAttribute("aria-expanded")).toBe("false");

    await open("settings-photos");
    expect(part("settings-photos").getAttribute("aria-expanded")).toBe("false");

    await followLink("settings-duplicates");
    expect(part("settings-photos").getAttribute("aria-expanded")).toBe("true");
  });

  it("starts with the everyday options and keeps the rest behind Advanced", async () => {
    for (const text of [
      "Language",
      "Light or dark",
      "Time per photo in a slideshow",
      "How you mark your best photos",
    ]) {
      expect(container.textContent).toContain(text);
    }
    for (const [area, sections] of Object.entries(ADVANCED)) {
      expect(part(area).getAttribute("aria-expanded")).toBe("false");
      for (const id of sections) expect(document.getElementById(id), id).toBeNull();

      await open(area);

      expect(part(area).getAttribute("aria-expanded")).toBe("true");
      for (const id of sections) expect(document.getElementById(id)?.tagName, id).toBe("SECTION");

      await open(area);
      for (const id of sections) expect(document.getElementById(id), id).toBeNull();
    }
    expect(container.textContent).not.toContain("usersettings.");
  });

  it.each(Object.entries(ADVANCED).flatMap(([area, sections]) => sections.map(section => [section, area] as const)))(
    "opens the Advanced part a link to #%s points into",
    async (section, area) => {
      await reopenPage(section);

      expect(document.getElementById(section)?.tagName).toBe("SECTION");
      const opened = Object.keys(ADVANCED).filter(id => part(id).getAttribute("aria-expanded") === "true");
      expect(opened).toEqual([area]);

      await open(area);
      expect(document.getElementById(section)).toBeNull();
    }
  );

  it.each(Object.entries(ADVANCED))("keeps the Advanced part of %s inside the area's card", async (area, sections) => {
    await open(area);

    const card = part(area).parentElement;
    for (const id of sections) expect(card?.contains(document.getElementById(id)), id).toBe(true);
  });

  it.each(Object.keys(ADVANCED))(
    "closes the Advanced part of %s from its end and returns to the toggle",
    async area => {
      await open(area);
      const hide = [...(document.getElementById(area)?.querySelectorAll("button") ?? [])].find(
        button => button.textContent === "Hide advanced"
      );

      await act(async () => hide?.click());

      expect(part(area).getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(part(area));
    }
  );

  it("opens no Advanced part for a link to an area", async () => {
    await reopenPage("settings-photos");
    expect(part("settings-photos").getAttribute("aria-expanded")).toBe("false");
  });

  it("names what differs from the standard on the closed part", async () => {
    mocks.defaults = { ...mocks.user, cluster_selection_epsilon: 0.95, default_timezone: "UTC" };
    mocks.user = { ...mocks.user, default_timezone: "Europe/Berlin" };
    await renderPage();

    expect(part("settings-photos").textContent).toContain("Different from the standard: Time zone");
    expect(part("settings-recognition").textContent).toContain(
      "Different from the standard: Join groups that look like the same person"
    );
    expect(part("settings-sharing").textContent).not.toContain("Different from the standard");
  });
});

describe("Settings face tags write-back", () => {
  beforeEach(async () => {
    await open("settings-photos");
    await open("settings-recognition");
  });

  function inputLabelled(text: string): HTMLInputElement {
    // A Mantine Switch's <label> also holds its description, so match the text
    // on the label or any element inside it.
    const labelled = Array.from(container.querySelectorAll("label, label *")).find(
      element => element.textContent === text
    );
    const label = labelled?.closest("label");
    const input = label?.htmlFor ? document.getElementById(label.htmlFor) : label?.querySelector("input");
    if (!(input instanceof HTMLInputElement)) {
      throw new Error(`no input labelled "${text}"`);
    }
    return input;
  }

  it("disables the face tags switch while metadata sync is Off (#2293)", () => {
    expect(inputLabelled("Write the names of people into your photo files").disabled).toBe(true);
    expect(container.textContent).toContain('First choose "Save to sidecar" or "Save to media file"');
  });

  it("enables the face tags switch once metadata is synced to a sidecar", async () => {
    await act(async () => {
      inputLabelled("Save to sidecar").click();
    });

    expect(inputLabelled("Write the names of people into your photo files").disabled).toBe(false);
    expect(container.textContent).not.toContain('First choose "Save to sidecar"');
  });
});

describe("Settings write edits to files (#2281)", () => {
  beforeEach(() => open("settings-photos"));

  /** The text of the radio option labelled `label`, its description included. */
  function optionText(label: string): string {
    const labelElement = Array.from(container.querySelectorAll("label")).find(element => element.textContent === label);
    const root = labelElement?.closest(".mantine-Radio-root");
    if (!root) throw new Error(`no radio option labelled "${label}"`);
    return root.textContent ?? "";
  }

  it("is called Write edits to files and no longer lists edits it does not write", () => {
    expect(container.textContent).toContain("Write edits to files");
    expect(container.textContent).not.toContain("Synchronize metadata to disk");
    expect(container.textContent).toContain("Copies your edits into your files, so other apps see them.");
    expect(container.textContent).not.toContain("Not written yet");
  });

  it("says what each option writes, from the one list of written fields", () => {
    expect(optionText("Off")).toContain("Your files are never changed.");
    expect(optionText("Save to sidecar")).toContain(
      "Writes ratings, dates, rotations, captions, tags, locations, rights, and labels to an .xmp file next to the photo. The photo itself is not changed."
    );
    expect(optionText("Save to media file")).toContain(
      "Writes ratings, dates, rotations, captions, tags, locations, rights, and labels into the photo file itself."
    );
  });

  it("warns that the media file option changes the originals", () => {
    expect(optionText("Save to media file")).toContain("This changes your originals, so keep a backup.");
  });

  it("says that only JPEG, PNG, TIFF and WebP files get the rotation (#2297)", () => {
    expect(optionText("Save to media file")).toContain(
      "Rotations are only written into JPEG, PNG, TIFF and WebP files; other formats, such as HEIC, AVIF and RAW, keep their rotation in LibrePhotos."
    );
  });

  it("points the face tag switch at the renamed setting", async () => {
    await open("settings-recognition");
    expect(container.textContent).toContain('under "Write edits to files"');
  });
});

describe("Settings default time zone (#2273)", () => {
  it("explains what the time zone is used for", async () => {
    await open("settings-photos");
    expect(container.textContent).toContain("Used for videos and photos that do not say in which time zone");
    expect(container.textContent).toContain("keep their date until you choose Apply under Dates on the Library page");
  });
});

describe("Settings sharing (#2273)", () => {
  const descriptions = () =>
    Array.from(document.getElementById("settings-sharing")?.querySelectorAll(".mantine-Switch-description") ?? []).map(
      element => element.textContent
    );

  it("goes away where sharing leads nowhere", async () => {
    expect(document.getElementById("settings-sharing")).not.toBeNull();
    mocks.showsSharing = false;
    await renderPage();
    expect(document.getElementById("settings-sharing")).toBeNull();
    expect(container.textContent).not.toContain("Sharing");
  });

  it("starts with the switch for the people you share with (#2722)", () => {
    expect(descriptions()).toEqual([
      "The people you share photos with always see the date, the place and the things in a photo. With this they also see the names you gave to people. Faces without a name are never shown.",
    ]);
  });

  it("describes each switch for public links, and that they apply to links already created", async () => {
    await open("settings-sharing");
    expect(container.textContent).toContain(
      "Links to a photo always follow these switches, also links you made earlier."
    );
    expect(descriptions().slice(1)).toEqual([
      "Show when photos were taken",
      "Show where photos were taken",
      "Show camera make, model, and settings",
      "Show photo descriptions",
      "Show recognized people in photos",
    ]);
  });
});

describe("Settings rating style (#2202)", () => {
  it("defaults to Favorites and says that removing a favorite brings the earlier stars back", () => {
    expect(container.textContent).toContain("How you mark your best photos");
    expect(container.textContent).toContain("Taking the mark away gives the photo back the stars it had before");
  });

  it("describes stars mode once Stars is picked", async () => {
    const stars = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]')).find(
      input => input.value === "stars"
    );
    if (!stars) throw new Error("no Stars option");
    await act(async () => stars.click());

    expect(stars.checked).toBe(true);
    expect(container.textContent).toContain(
      "Give a photo 1 to 5 stars. Photos with 4 or more stars are your favorites."
    );
    expect(container.textContent).not.toContain("Taking the mark away");
  });

  it("keeps the pick when the profile is fetched again before it is saved", async () => {
    const stars = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]')).find(
      input => input.value === "stars"
    );
    if (!stars) throw new Error("no Stars option");
    await act(async () => stars.click());

    mocks.user = { ...mocks.user };
    await renderPage();

    expect(stars.checked).toBe(true);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
