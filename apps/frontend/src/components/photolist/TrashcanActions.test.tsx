import { PigPhoto } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import type { Selected } from "./photoListSelection";
import { TrashcanActions } from "./TrashcanActions";

type Snapshot = { at: string; digest: string | null };
type Purge = { selection: unknown; bound?: { expectedCount: number; trashedBefore?: string; expectedDigest?: string } };
type PurgeOptions = { onSelectionChanged?: (now: { count: number; snapshot: Snapshot | null }) => void };

const stubs = vi.hoisted(() => ({
  purge: vi.fn<(request: Purge, callbacks?: { onSuccess?: () => void }) => void>(),
  options: {} as PurgeOptions,
}));

vi.mock("@tanstack/react-router", () => ({ useLocation: () => ({ pathname: "/deleted" }) }));
vi.mock("../../api_client/photos/hooks", () => ({
  useMarkPhotosDeletedMutation: () => ({ mutate: () => undefined }),
  usePurgeDeletedPhotosMutation: (options: PurgeOptions) => {
    stubs.options = options;
    return { mutate: stubs.purge, isPending: false };
  },
}));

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
});

const unmounts: (() => void)[] = [];
beforeEach(() => stubs.purge.mockReset());
afterEach(() => {
  while (unmounts.length) defined(unmounts.pop())();
  document.body.innerHTML = "";
});

const allOfTwo: Selected = { kind: "all", query: { in_trashcan: true }, excluded: [], leftOut: 0, total: 2 };

const LISTED = { at: "2026-12-01T10:00:00.000000Z", digest: "listed" };
const NOW = { at: "2026-12-01T10:05:00.000000Z", digest: "now" };

async function render(selected: Selected) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <MantineProvider env="test">
        <TrashcanActions selected={selected} snapshot={LISTED} onDone={() => undefined} />
      </MantineProvider>
    )
  );
  unmounts.push(() => act(() => root.unmount()));
}

function button(label: string): HTMLButtonElement {
  const found = Array.from(document.body.querySelectorAll("button")).find(
    element => element.getAttribute("aria-label") === label || element.textContent?.trim() === label
  );
  return defined(found, label);
}

async function confirmDelete() {
  const confirm = Array.from(document.body.querySelectorAll("[role=dialog] button")).at(-1);
  await act(async () => {
    if (confirm instanceof HTMLButtonElement) confirm.click();
  });
}

describe("TrashcanActions' Delete permanently", () => {
  it("sends the number of photos the user confirmed and the listing's snapshot and digest with a select all", async () => {
    await render(allOfTwo);
    await act(async () => button("Delete 2 photos permanently").click());
    await confirmDelete();

    expect(stubs.purge).toHaveBeenCalledTimes(1);
    expect(defined(stubs.purge.mock.calls[0])[0].bound).toEqual({
      expectedCount: 2,
      trashedBefore: LISTED.at,
      expectedDigest: LISTED.digest,
    });
  });

  it("asks again with the count the server holds when the trash changed, and sends that count and snapshot", async () => {
    await render(allOfTwo);
    await act(async () => button("Delete 2 photos permanently").click());
    await confirmDelete();

    await act(async () => stubs.options.onSelectionChanged?.({ count: 3, snapshot: NOW }));

    expect(document.body.textContent).toContain("Delete 3 photos permanently?");
    expect(document.body.textContent).toContain("3 photos match the selection now");
    await confirmDelete();
    expect(stubs.purge).toHaveBeenCalledTimes(2);
    expect(defined(stubs.purge.mock.calls[1])[0].bound).toEqual({
      expectedCount: 3,
      trashedBefore: NOW.at,
      expectedDigest: NOW.digest,
    });
  });

  it("sends no count for photos picked one by one", async () => {
    await render({
      kind: "some",
      items: [PigPhoto.parse({ id: "00000000-0000-4000-8000-000000000001", image_hash: "h1", aspectRatio: 1 })],
    });
    await act(async () => button("Delete permanently").click());
    await confirmDelete();

    expect(defined(stubs.purge.mock.calls[0])[0].bound).toBeUndefined();
  });
});
