import type { NameShare } from "@librephotos/api-client";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompletePersonFaceList } from "../../api_client/faces";
import { sharedGroup } from "../facedashboard/sharedNames.test-utils";
import { useHasNewNames, useNamesLookedAt } from "./useNewNames";

const ANNA = { id: 1, username: "anna", first_name: "Anna", last_name: "Keller" };
const BEN = { id: 2, username: "ben", first_name: "Ben", last_name: "Keller" };
const share = (id: number, owner = ANNA, recipient = BEN): NameShare => ({
  id,
  owner,
  recipient,
  everyone: null,
  groups: null,
  created_at: "2026-12-20T10:00:00Z",
});

const stubs = vi.hoisted(() => {
  const state: { shares: NameShare[]; names: CompletePersonFaceList } = { shares: [], names: [] };
  return { state, askedForNames: vi.fn<(enabled: boolean) => void>() };
});

vi.mock("../../api_client/nameShares/hooks", () => ({
  useNameSharesQuery: (enabled: boolean) => ({ data: enabled ? stubs.state.shares : undefined }),
}));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: { id: 2 } }),
}));
vi.mock("../../api_client/faces/hooks", () => ({
  useFetchSharedNamesQuery: (_view: unknown, enabled: boolean) => {
    stubs.askedForNames(enabled);
    return { data: enabled ? stubs.state.names : undefined };
  },
}));
vi.mock("../sharing/useShowsSharing", () => ({ useShowsSharing: () => true }));

let root: Root;

function Host({ looking }: Readonly<{ looking: boolean }>) {
  useNamesLookedAt(looking);
  return useHasNewNames() ? "new" : "nothing";
}

const render = (looking = false) => act(async () => root.render(<Host looking={looking} />));
const shown = () => document.body.textContent;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  localStorage.clear();
  stubs.state.shares = [share(7)];
  stubs.state.names = [sharedGroup(50, "Gerda", 2)];
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe("the mark for names from others", () => {
  it("shows until they were looked at, and stays away afterwards", async () => {
    await render();
    expect(shown()).toBe("new");

    await render(true);
    expect(shown()).toBe("nothing");
    await render();
    expect(shown()).toBe("nothing");
  });

  it("comes back for another share", async () => {
    await render(true);
    stubs.state.shares = [share(7), share(8)];
    await render();
    expect(shown()).toBe("new");
  });

  it("waits until there is a face to answer", async () => {
    stubs.state.names = [];
    await render();
    expect(shown()).toBe("nothing");
  });

  it("asks for no names without an unseen share from someone else", async () => {
    stubs.state.shares = [share(9, BEN, ANNA)];
    await render();
    expect(shown()).toBe("nothing");
    expect(stubs.askedForNames.mock.calls.every(([enabled]) => !enabled)).toBe(true);
  });
});
