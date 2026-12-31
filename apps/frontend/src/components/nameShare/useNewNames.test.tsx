import type { NameShare } from "@librephotos/api-client";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompletePersonFaceList } from "../../api_client/faces";
import { sharedGroup } from "../facedashboard/sharedNames.test-utils";
import { markNamesSeen, seenNamesOf } from "./seenNames";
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
  const state: { shares: NameShare[]; names: CompletePersonFaceList; self: number } = {
    shares: [],
    names: [],
    self: 2,
  };
  return { state, askedForNames: vi.fn<(enabled: boolean) => void>() };
});

vi.mock("../../api_client/nameShares/hooks", () => ({
  useNameSharesQuery: (enabled: boolean) => ({ data: enabled ? stubs.state.shares : undefined }),
}));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: { id: stubs.state.self } }),
}));
vi.mock("../../api_client/faces/hooks", () => ({
  useFetchSharedNamesQuery: (_view: unknown, enabled: boolean) => {
    stubs.askedForNames(enabled);
    return { data: enabled ? stubs.state.names : undefined };
  },
}));

let root: Root;

const GERDA = sharedGroup(50, "Gerda", 2);
const OTTO = sharedGroup(51, "Otto", 1);
const ELKE = sharedGroup(52, "Elke", 3);

function Host({ looking }: Readonly<{ looking: boolean }>) {
  useNamesLookedAt(looking ? stubs.state.names : []);
  return useHasNewNames() ? "new" : "nothing";
}

const render = (looking = false) => act(async () => root.render(<Host looking={looking} />));
const shown = () => document.body.textContent;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  localStorage.clear();
  Object.assign(stubs.state, { shares: [share(7)], names: [GERDA, OTTO], self: 2 });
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

  it("comes back for a name that arrives later", async () => {
    await render(true);
    stubs.state.names = [GERDA, OTTO, ELKE];
    await render();
    expect(shown()).toBe("new");

    await render(true);
    expect(shown()).toBe("nothing");
  });

  it("stays away when a name is answered, undone or ends", async () => {
    await render(true);
    stubs.state.names = [OTTO];
    await render();
    expect(shown()).toBe("nothing");

    stubs.state.names = [OTTO, ELKE];
    await render(true);
    stubs.state.names = [GERDA, OTTO, ELKE];
    await render();
    expect(shown()).toBe("nothing");
  });

  it("is kept for each account of a shared browser", async () => {
    await render(true);
    stubs.state.self = 3;
    stubs.state.shares = [share(8, ANNA, { ...BEN, id: 3 })];
    await render();
    expect(shown()).toBe("new");
    await render(true);

    stubs.state.self = 2;
    stubs.state.shares = [share(7)];
    await render();
    expect(shown()).toBe("nothing");
  });

  it("waits until there is a face to answer", async () => {
    stubs.state.names = [];
    await render();
    expect(shown()).toBe("nothing");
  });

  it("asks for no names without a share from someone else", async () => {
    stubs.state.shares = [share(9, BEN, ANNA)];
    await render();
    expect(shown()).toBe("nothing");
    expect(stubs.askedForNames.mock.calls.every(([enabled]) => !enabled)).toBe(true);
  });
});

describe("the names an account has seen", () => {
  const upTo = (count: number, from = 1) => Array.from({ length: count }, (_unused, index) => from + index);

  it("keeps the latest 500, and always all that were shown last", () => {
    markNamesSeen(2, upTo(500));
    markNamesSeen(2, [501]);
    expect(seenNamesOf(2)).toHaveLength(500);
    expect(seenNamesOf(2)).toContain(501);

    markNamesSeen(2, upTo(600, 1000));
    expect(seenNamesOf(2)).toEqual(upTo(600, 1000));
  });

  it("keeps the latest ten accounts", () => {
    for (const userId of upTo(11)) markNamesSeen(userId, [50]);
    expect(seenNamesOf(1)).toEqual([]);
    expect(seenNamesOf(2)).toEqual([50]);
    expect(seenNamesOf(11)).toEqual([50]);
  });
});
