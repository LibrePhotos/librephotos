import type { ListUser, NameShare } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  useCreateNameShareMutation,
  useDeleteNameShareMutation,
  useUpdateNameShareMutation,
} from "../../api_client/nameShares/hooks";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { NamesFromOthersSection } from "./NamesFromOthersSection";
import { YourNamesSection } from "./YourNamesSection";

type Create = ReturnType<typeof useCreateNameShareMutation>["mutate"];
type Update = ReturnType<typeof useUpdateNameShareMutation>["mutate"];
type Remove = ReturnType<typeof useDeleteNameShareMutation>["mutate"];

const ME = { id: 1, username: "anna", first_name: "Anna", last_name: "Keller" };
const BEN = { id: 2, username: "ben", first_name: "Ben", last_name: "Keller" };
const MILA = { id: 3, username: "mila", first_name: "Mila", last_name: "Keller" };
const FAMILY = { id: 11, name: "Family" };
const WORK = { id: 12, name: "Work" };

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
  const state: { shares: NameShare[]; users: Partial<ListUser>[]; groups: { id: number; name: string }[] } = {
    shares: [],
    users: [],
    groups: [],
  };
  return { state, create: vi.fn<Create>(), update: vi.fn<Update>(), remove: vi.fn<Remove>() };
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
  stubs.state = Object.assign(stubs.state, { shares: [], users: [], groups: [] });
  vi.clearAllMocks();
  document.body.innerHTML = "";
});

async function render(section: React.ReactNode, state: Partial<typeof stubs.state>) {
  Object.assign(stubs.state, state);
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

    await click("Work");
    await click("Share with Ben");
    expect(defined(stubs.create.mock.calls[0])[0].choice).toEqual({ everyone: false, group_ids: [12] });
  });

  it("offers no choice between groups to someone who has none", async () => {
    await render(<YourNamesSection />, { users: [ME, BEN] });
    await click("Share names");

    expect(named("Groups")).toBeUndefined();
    expect(text()).toContain("Everyone you named.");
    expect(document.querySelector("a[href='/album/persons']")?.textContent).toBe("Make a group to share only some");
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
    await click("Work");
    await click("Save");
    expect(defined(stubs.update.mock.calls[0])[0]).toEqual({
      shareId: 7,
      choice: { everyone: false, group_ids: [11, 12] },
    });

    await click("Stop sharing");
    expect(defined(stubs.remove.mock.calls[0])[0]).toEqual({ shareId: 7, side: "owner", name: "Ben" });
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

    const stop = Array.from(document.querySelectorAll("button")).filter(button => button.textContent === "Stop");
    await act(async () => defined(stop.at(-1)).click());
    expect(defined(stubs.remove.mock.calls[0])[0]).toEqual({ shareId: 8, side: "recipient", name: "Mila" });
  });
});
