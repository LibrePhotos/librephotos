import { User } from "@librephotos/api-client";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { useUserSettingsDraft } from "./useUserSettingsDraft";

const patches = vi.hoisted(() => [] as unknown[]);
const timeout = vi.hoisted(() => ({ refresh: vi.fn<() => Promise<unknown>>(), notice: vi.fn<() => void>() }));
const held = vi.hoisted(() => ({ answers: [] as (() => void)[], hold: false }));

vi.mock("../../api_client/user/hooks", () => ({
  useRefreshUserSelfDetails: () => timeout.refresh,
  useUpdateUserMutation: () => ({
    mutateAsync: (patch: unknown) => {
      patches.push(patch);
      if (!held.hold) return Promise.resolve(patch);
      return new Promise(resolve => held.answers.push(() => resolve(patch)));
    },
  }),
}));

vi.mock("../../service/notifications", async importOriginal => {
  const actual = await importOriginal<typeof import("../../service/notifications")>();
  return { ...actual, notification: { ...actual.notification, saveUnconfirmed: timeout.notice } };
});

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});
const unmounts: (() => void)[] = [];
afterEach(() => {
  while (unmounts.length) defined(unmounts.pop())();
  patches.length = 0;
  held.answers.length = 0;
  held.hold = false;
  timeout.refresh.mockReset().mockResolvedValue({});
  timeout.notice.mockReset();
  vi.useRealTimers();
});

const stored = User.parse({
  id: 1,
  username: "ada",
  email: "",
  confidence: 0.1,
  transcode_videos: false,
  semantic_search_topk: 0,
  first_name: "Ada",
  public_photo_samples: [],
  last_name: "",
  public_photo_count: 0,
  date_joined: "2026-01-01T00:00:00Z",
  photo_count: 0,
  favorite_min_rating: 4,
  image_scale: 2,
  save_metadata_to_disk: "OFF",
  datetime_rules: "[]",
  default_timezone: "UTC",
  public_sharing: false,
  min_cluster_size: 0,
  min_samples: 1,
  cluster_selection_epsilon: 0.05,
  llm_settings: null,
  photo_order: "newest",
});

async function mount() {
  let server = stored;
  let latest: ReturnType<typeof useUserSettingsDraft> | undefined;
  function Host() {
    latest = useUserSettingsDraft(server);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  const render = () => act(async () => root.render(<Host />));
  await render();
  unmounts.push(() => act(() => root.unmount()));
  return {
    current: () => defined(latest),
    serverChanges: async (next: User) => {
      server = next;
      await render();
    },
  };
}

it("saves only the edited fields, so a field changed elsewhere after the first edit is not sent back", async () => {
  const draft = await mount();
  await act(async () => draft.current().edit(user => ({ ...user, first_name: "Grace" })));
  await draft.serverChanges({ ...stored, photo_order: "oldest" });

  await act(async () => void (await draft.current().save()));

  expect(patches).toEqual([{ id: 1, first_name: "Grace" }]);
});

it("shows a field changed elsewhere while the edits stay", async () => {
  const draft = await mount();
  await act(async () => draft.current().edit(user => ({ ...user, first_name: "Grace" })));
  await draft.serverChanges({ ...stored, photo_order: "oldest" });

  expect(draft.current().user).toMatchObject({ first_name: "Grace", photo_order: "oldest" });
  expect(draft.current().pending).toBe(true);
});

it("sends a field set back while the save of its change was out, so the server keeps the newest", async () => {
  held.hold = true;
  const draft = await mount();
  await act(async () => draft.current().edit(user => ({ ...user, first_name: "Grace" })));
  await act(async () => void draft.current().save());
  await act(async () => draft.current().edit(user => ({ ...user, first_name: "Ada" })));
  await act(async () => void draft.current().save());

  await act(async () => defined(held.answers[0])());
  await act(async () => defined(held.answers[1])());

  expect(patches).toEqual([
    { id: 1, first_name: "Grace" },
    { id: 1, first_name: "Ada" },
  ]);
});

it("says when a save never answers, refetches the profile and keeps the edits", async () => {
  vi.useFakeTimers();
  held.hold = true;
  const draft = await mount();
  await act(async () => draft.current().edit(user => ({ ...user, first_name: "Grace" })));
  await act(async () => void draft.current().save());

  await act(async () => vi.advanceTimersByTime(30_000));

  expect(timeout.notice).toHaveBeenCalledTimes(1);
  expect(timeout.refresh).toHaveBeenCalledTimes(1);
  expect(draft.current().user).toMatchObject({ first_name: "Grace" });
  expect(draft.current().pending).toBe(true);
});
