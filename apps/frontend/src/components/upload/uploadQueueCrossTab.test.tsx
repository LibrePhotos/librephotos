import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { clearAuthCookies, setAuthCookie } from "../../api_client/authCookies";
import { followOtherTabs } from "../../api_client/session";
import { defined } from "../../util/defined.test-utils";
import { clearAtSessionBoundary, createQueueStore, type QueueStore } from "./uploadQueueStore";
import { useUploadQueue, type UploadQueue } from "./useUploadQueue";

type ChunkCall = { form_data: FormData; offset: number; chunk_size: number; owner: number | null };
type FinishCall = { formData: FormData; shouldInvalidate: boolean; owner: number | null };

const stubs = vi.hoisted(() => ({
  user: { id: 7 },
  md5: vi.fn<(file: File, isCancelled?: () => boolean) => Promise<string>>(),
  request: vi.fn<(url: string, options?: { onlyForUser?: number }) => Promise<unknown>>(),
  uploadChunk: vi.fn<(opts: ChunkCall) => Promise<unknown>>(),
  uploadFinished: vi.fn<(opts: FinishCall) => Promise<unknown>>(),
  reloads: { count: 0 },
}));

vi.mock("../../api_client/pageLoad", () => ({
  loadPage: () => {},
  reloadPage: () => {
    stubs.reloads.count += 1;
  },
}));
vi.mock("../../api_client/api", () => ({
  apiClient: { request: stubs.request },
  queryClient: { invalidateQueries: () => {} },
}));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user }),
}));
vi.mock("../../api_client/upload", async importOriginal => ({
  ...(await importOriginal<typeof import("../../api_client/upload")>()),
  useUploadMutation: () => ({ mutateAsync: stubs.uploadChunk }),
  useUploadFinishedMutation: () => ({ mutateAsync: stubs.uploadFinished }),
  invalidateUploadQueries: () => {},
  useRefreshUploadAlbums: () => () => {},
  sealUploadImports: async () => {},
}));
vi.mock("./chunkedUpload", async importOriginal => ({
  ...(await importOriginal<typeof import("./chunkedUpload")>()),
  calculateMD5: stubs.md5,
}));

let store: QueueStore;
let shown: UploadQueue | undefined;

function Tab() {
  shown = useUploadQueue(store);
  return null;
}

let root: Root;
let releaseChunk = () => {};
const tick = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const settle = async () => {
  for (let i = 0; i < 50 && defined(shown).isUploading; i += 1) await tick();
};
const until = async (done: () => boolean) => {
  for (let i = 0; i < 50 && !done(); i += 1) await tick();
};
const file = (name: string, bytes: number) => new File([new Uint8Array(bytes)], name, { type: "image/jpeg" });
const chunkOwners = () => stubs.uploadChunk.mock.calls.map(([opts]) => opts.owner);
const ALICE = 7;
const BOB = 8;
let tokenCount = 0;
const jwt = (userId: number) => {
  tokenCount += 1;
  const payload = btoa(JSON.stringify({ user_id: String(userId), jti: tokenCount, exp: 9999999999 }));
  return `h.${payload.replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")}.s`;
};
const signInCookies = (userId: number) => {
  setAuthCookie("access", jwt(userId));
  setAuthCookie("refresh", jwt(userId));
};

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(async () => {
  vi.clearAllMocks();
  stubs.user = { id: ALICE };
  stubs.reloads.count = 0;
  stubs.md5.mockImplementation(async f => `md5-${f.name}`);
  stubs.request.mockResolvedValue({ exists: false });
  stubs.uploadChunk.mockImplementation(async opts => ({ upload_id: "u1", offset: opts.offset + opts.chunk_size }));
  stubs.uploadChunk.mockImplementationOnce(
    opts =>
      new Promise(resolve => {
        releaseChunk = () => resolve({ upload_id: "u1", offset: opts.offset + opts.chunk_size });
      })
  );
  stubs.uploadFinished.mockResolvedValue({ job_id: "j1", photo_id: "p1" });
  signInCookies(ALICE);
  store = createQueueStore();
  onTestFinished(clearAtSessionBoundary(store));
  onTestFinished(followOtherTabs());
  root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(<Tab />);
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  clearAuthCookies();
});

const aliceUploading = async () => {
  await act(async () => {
    defined(shown).start([file("alice-big.jpg", 2_500_000), file("alice-next.jpg", 10)]);
  });
  await tick();
  expect(defined(shown).items.map(i => i.status)).toEqual(["uploading", "pending"]);
  expect(chunkOwners()).toEqual([ALICE]);
};

const otherTabPosts = (user: number | null) => {
  const otherTab = new BroadcastChannel("librephotos-session");
  otherTab.postMessage({ user });
  otherTab.close();
};

const aliceSendsNothingMore = async () => {
  await act(async () => {
    releaseChunk();
  });
  await settle();
  expect(stubs.uploadChunk).toHaveBeenCalledTimes(1);
  expect(stubs.uploadFinished).not.toHaveBeenCalled();
  expect(stubs.request).toHaveBeenCalledTimes(1);
  expect(defined(shown).items).toEqual([]);
  expect(defined(shown).isUploading).toBe(false);
};

const bobUploads = async () => {
  stubs.user = { id: BOB };
  await act(async () => {
    root.render(<Tab />);
  });
  await act(async () => {
    defined(shown).start([file("bob.jpg", 10)]);
  });
  await settle();
  expect(defined(shown).items.map(i => [i.file.name, i.status])).toEqual([["bob.jpg", "done"]]);
  expect(chunkOwners()).toEqual([ALICE, BOB]);
  expect(defined(stubs.uploadChunk.mock.calls[1])[0].form_data.get("user")).toBe("8");
  expect(stubs.uploadFinished.mock.calls.map(([opts]) => opts.owner)).toEqual([BOB]);
  expect(stubs.request.mock.calls.at(-1)?.[1]?.onlyForUser).toBe(BOB);
};

const aliceFinishes = async () => {
  await act(async () => {
    releaseChunk();
  });
  await settle();
  expect(defined(shown).items.map(i => i.status)).toEqual(["done", "done"]);
  expect(stubs.uploadFinished.mock.calls.map(([opts]) => opts.owner)).toEqual([ALICE, ALICE]);
  expect(stubs.request.mock.calls.map(([, options]) => options?.onlyForUser)).toEqual([ALICE, ALICE]);
  expect(stubs.reloads.count).toBe(0);
};

describe("the upload queue when another tab changes the session", () => {
  it("is cleared, and the page loads again, when another tab signs in as someone else while a chunk is in flight", async () => {
    await aliceUploading();

    signInCookies(BOB);
    otherTabPosts(BOB);
    await until(() => stubs.reloads.count > 0);
    expect(stubs.reloads.count).toBe(1);
    expect(defined(shown).items).toEqual([]);

    await aliceSendsNothingMore();
    await bobUploads();
  });

  it("sends nothing more of the old user's files when the cookies changed and no message came", async () => {
    await aliceUploading();

    signInCookies(BOB);
    await aliceSendsNothingMore();
    expect(stubs.reloads.count).toBe(1);

    await bobUploads();
  });

  it("stops when the user logged out in another tab", async () => {
    await aliceUploading();

    clearAuthCookies();
    otherTabPosts(null);
    await until(() => stubs.reloads.count > 0);
    await aliceSendsNothingMore();
    expect(stubs.reloads.count).toBe(1);
  });

  it("keeps uploading when the password changed and the session was renewed for the same user", async () => {
    await aliceUploading();

    signInCookies(ALICE);
    await aliceFinishes();
  });

  it("keeps uploading, and does not reload, when the same user signs in again in another tab", async () => {
    await aliceUploading();

    signInCookies(ALICE);
    otherTabPosts(ALICE);
    await tick();
    await tick();
    expect(defined(shown).items.map(i => i.status)).toEqual(["uploading", "pending"]);
    await aliceFinishes();
  });
});
