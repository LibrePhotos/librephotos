import type { ListUser, NameShare, PersonGroup } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Person, useCreatePersonGroupMutation } from "../../api_client/albums/hooks";
import type { CompletePersonFaceList } from "../../api_client/faces";
import type {
  useCreateNameShareMutation,
  useDeleteNameShareMutation,
  useUpdateNameShareMutation,
} from "../../api_client/nameShares/hooks";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { sharedGroup } from "../facedashboard/sharedNames.test-utils";
import { NamesFromOthersSection } from "./NamesFromOthersSection";
import { YourNamesSection } from "./YourNamesSection";

type Create = ReturnType<typeof useCreateNameShareMutation>["mutate"];
type Update = ReturnType<typeof useUpdateNameShareMutation>["mutate"];
type CreateGroup = ReturnType<typeof useCreatePersonGroupMutation>["mutateAsync"];
type Remove = ReturnType<typeof useDeleteNameShareMutation>["mutate"];

const ME = { id: 1, username: "anna", first_name: "Anna", last_name: "Keller" };
const BEN = { id: 2, username: "ben", first_name: "Ben", last_name: "Keller" };
const MILA = { id: 3, username: "mila", first_name: "Mila", last_name: "Keller" };
const FAMILY = { id: 11, name: "Family", person_count: 3 };
const WORK = { id: 12, name: "Work", person_count: 1 };
const EMPTY = { id: 13, name: "School", person_count: 0 };
const person = (id: number, name: string): Person => ({
  id: String(id),
  name,
  face_url: "",
  face_count: 4,
  face_photo_url: "",
  video: false,
  group_ids: [],
  birth_date: null,
  hidden: false,
});
const GERDA = person(40, "Gerda");

const share = (overrides: Partial<NameShare> = {}): NameShare => ({
  id: 7,
  owner: ME,
  recipient: BEN,
  everyone: false,
  groups: [FAMILY],
  created_at: "2026-12-20T10:00:00Z",
  ...overrides,
});

const stubs = vi.hoisted(() => {
  const none = (): {
    shares: NameShare[];
    users: Partial<ListUser>[];
    groups: PersonGroup[];
    people: Person[];
    names: CompletePersonFaceList;
  } => ({ shares: [], users: [], groups: [], people: [], names: [] });
  return {
    none,
    state: none(),
    create: vi.fn<Create>(),
    update: vi.fn<Update>(),
    remove: vi.fn<Remove>(),
    createGroup: vi.fn<CreateGroup>(),
  };
});

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: React.ComponentProps<"a"> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("../../api_client/nameShares/hooks", () => ({
  useNameSharesQuery: () => ({
    data: stubs.state.shares,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: () => Promise.resolve(),
  }),
  useCreateNameShareMutation: () => ({ mutate: stubs.create, isPending: false }),
  useUpdateNameShareMutation: () => ({ mutate: stubs.update, isPending: false }),
  useDeleteNameShareMutation: () => ({ mutate: stubs.remove, isPending: false }),
}));
vi.mock("../../api_client/user/hooks", () => ({ useFetchUserListQuery: () => ({ data: stubs.state.users }) }));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: { id: 1 } }),
}));
vi.mock("../../api_client/albums/hooks", () => ({
  useFetchPersonGroupsQuery: () => ({ data: stubs.state.groups }),
  useFetchPeopleAlbumsQuery: () => ({ data: stubs.state.people }),
  useCreatePersonGroupMutation: () => ({ mutateAsync: stubs.createGroup, isPending: false }),
  shownPeople: (people: Person[]) => people,
}));
vi.mock("../../api_client/faces/hooks", () => ({
  useFetchSharedNamesQuery: () => ({ data: stubs.state.names }),
}));

let root: Root | undefined;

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
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => {};
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  Object.assign(stubs.state, stubs.none());
  vi.clearAllMocks();
  document.body.innerHTML = "";
});

async function render(section: React.ReactNode, state: Partial<typeof stubs.state>) {
  Object.assign(stubs.state, { people: [GERDA] }, state);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const mounted = createRoot(container);
  root = mounted;
  await act(async () => mounted.render(<MantineProvider env="test">{section}</MantineProvider>));
}

const named = (name: string) =>
  Array.from(document.querySelectorAll<HTMLElement>("button, input")).find(
    element =>
      element.textContent?.trim() === name ||
      element.getAttribute("aria-label") === name ||
      (element instanceof HTMLInputElement && element.labels?.[0]?.textContent === name)
  );
const click = (name: string) => act(async () => defined(named(name), name).click());
const clickLast = (name: string) =>
  act(async () =>
    defined(Array.from(document.querySelectorAll("button")).findLast(button => button.textContent === name)).click()
  );
const choose = (name: string) =>
  act(async () =>
    defined(
      Array.from(document.querySelectorAll<HTMLElement>("[role=option]")).find(option =>
        option.textContent?.endsWith(name)
      ),
      name
    ).click()
  );
const type = (label: string, value: string) =>
  act(async () => {
    const input = defined(named(label), label);
    defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set).call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const text = () => {
  const copy = document.createElement("div");
  copy.innerHTML = document.body.innerHTML;
  copy.querySelectorAll("style").forEach(style => style.remove());
  return copy.textContent ?? "";
};

describe("the Names row on the Sharing page (#632)", () => {
  it("is not there on a server without other accounts", async () => {
    await render(<YourNamesSection />, { users: [ME] });

    expect(text()).toBe("");
  });

  it("shares everyone with the only other account in two clicks", async () => {
    await render(<YourNamesSection />, { users: [ME, BEN], groups: [FAMILY] });
    await click("Share names");
    await click("Share with Ben");

    expect(defined(stubs.create.mock.calls[0])[0]).toEqual({
      recipientId: 2,
      recipientName: "Ben",
      choice: { everyone: true, group_ids: [] },
    });
  });

  it("shares the groups that are picked, and nothing while none is", async () => {
    await render(<YourNamesSection />, { users: [ME, BEN], groups: [FAMILY, WORK] });
    await click("Share names");
    await click("Groups");
    await click("Share with Ben");
    expect(stubs.create).not.toHaveBeenCalled();
    expect(text()).toContain("Choose at least one group");

    await click("Work1");
    await click("Share with Ben");
    expect(defined(stubs.create.mock.calls[0])[0].choice).toEqual({ everyone: false, group_ids: [12] });
  });

  it("shows how many people a group has, and does not offer an empty one", async () => {
    await render(<YourNamesSection />, { users: [ME, BEN], groups: [FAMILY, EMPTY] });
    await click("Share names");
    await click("Groups");

    expect(defined(named("Family3")).matches(":disabled")).toBe(false);
    expect(defined(named("School0")).matches(":disabled")).toBe(true);
  });

  it("makes a group on the way, and comes back with it chosen", async () => {
    stubs.createGroup.mockResolvedValue({ id: 14, name: "Cousins", person_count: 1 });
    await render(<YourNamesSection />, { users: [ME, BEN, MILA] });
    await click("Share names");
    await act(async () =>
      defined(document.querySelector<HTMLElement>("[role=combobox], [aria-haspopup=listbox]")).click()
    );
    await choose("Ben Keller");
    await click("Groups");
    await click("New group");
    await click("Create group");
    expect(text()).toContain("Choose at least one person");

    await type("Group name", "Cousins");
    await act(async () => defined(named("People")).click());
    await choose("Gerda");
    await click("Create group");
    expect(stubs.createGroup).toHaveBeenCalledWith({ name: "Cousins", personIds: [40] });

    await click("Share with Ben");
    expect(defined(stubs.create.mock.calls[0])[0]).toEqual({
      recipientId: 2,
      recipientName: "Ben",
      choice: { everyone: false, group_ids: [14] },
    });
  });

  it("leads someone who named nobody to their faces instead", async () => {
    await render(<YourNamesSection />, { users: [ME, BEN], people: [] });
    await click("Share names");

    expect(text()).toContain("You have not named anyone yet");
    expect(document.querySelector("a[href='/faces']")?.textContent).toBe("Name people");
    expect(named("Share with Ben")).toBeUndefined();
  });

  it("asks who before it shares when there are several accounts", async () => {
    await render(<YourNamesSection />, { users: [ME, BEN, MILA] });
    await click("Share names");
    await click("Share");

    expect(stubs.create).not.toHaveBeenCalled();
    expect(text()).toContain("Choose who gets your names");
  });

  it("shows who gets which names, changes them and stops", async () => {
    await render(<YourNamesSection />, { shares: [share()], users: [ME, BEN], groups: [FAMILY, WORK] });
    expect(text()).toContain("Family");
    expect(named("Share names")).toBeUndefined();

    await click("Change: Ben");
    await click("Work1");
    await click("Save");
    expect(defined(stubs.update.mock.calls[0])[0]).toEqual({
      shareId: 7,
      choice: { everyone: false, group_ids: [11, 12] },
    });

    await click("Stop sharing");
    expect(stubs.remove).not.toHaveBeenCalled();
    expect(text()).toContain("Stop sharing with Ben?");
    await clickLast("Stop sharing");
    expect(defined(stubs.remove.mock.calls[0])[0]).toEqual({ shareId: 7, side: "owner", name: "Ben" });
  });

  it("returns the focus to Change when its dialog closes, also the first time", async () => {
    await render(<YourNamesSection />, { shares: [share()], users: [ME, BEN], groups: [FAMILY] });
    const change = defined(named("Change: Ben"));
    change.focus();
    await click("Change: Ben");
    expect(document.activeElement).not.toBe(change);

    await act(async () => {
      defined(document.querySelector("[role=dialog]")).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
      );
      await new Promise(resolve => setTimeout(resolve, 50));
    });
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.activeElement).toBe(change);
  });

  it("says so when the shared groups are all gone", async () => {
    await render(<YourNamesSection />, { shares: [share({ groups: [] })], users: [ME, BEN] });

    expect(text()).toContain("No one");
  });
});

describe("names from others on the Sharing page (#632)", () => {
  const received = share({ id: 8, owner: MILA, recipient: ME, everyone: null, groups: null });

  it("are not mentioned while nobody shares any", async () => {
    await render(<NamesFromOthersSection />, { shares: [share()] });

    expect(text()).toBe("");
  });

  it("can be stopped after a question that says what stays", async () => {
    await render(<NamesFromOthersSection />, { shares: [received] });
    expect(text()).toContain("Names from Mila Keller");
    await click("Stop names from Mila?");
    expect(text()).toContain("The ones you said yes to stay.");
    expect(stubs.remove).not.toHaveBeenCalled();

    await clickLast("Stop");
    expect(defined(stubs.remove.mock.calls[0])[0]).toEqual({ shareId: 8, side: "recipient", name: "Mila" });
  });

  it("offers to review the faces that wait for an answer, and only then", async () => {
    await render(<NamesFromOthersSection />, { shares: [received] });
    expect(document.querySelector("a")).toBeNull();
    await act(async () => root?.unmount());

    const from = { ...MILA };
    const names = [sharedGroup(50, "Gerda", 2), sharedGroup(51, "Otto", 1)].map(group => ({
      ...group,
      sharedName: { ...group.sharedName, from },
    }));
    await render(<NamesFromOthersSection />, { shares: [received], names: [...names, sharedGroup(52, "Ida", 4)] });
    const review = defined(document.querySelector("a[href='/faces']"));
    expect([review.textContent, review.getAttribute("aria-label")]).toEqual([
      "Review 3",
      "Review 3 faces named by Mila",
    ]);
  });
});
