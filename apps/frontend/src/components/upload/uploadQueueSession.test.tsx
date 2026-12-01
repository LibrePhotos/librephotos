import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { useLoginMutation } from "../../api_client/auth/hooks/useLoginMutation";
import { clearAuthCookies, getAuthCookie, setAuthCookie } from "../../api_client/authCookies";
import { beginLogout, expireSession } from "../../api_client/session";
import { defined } from "../../util/defined.test-utils";
import { clearAtSessionBoundary, createQueueStore, type QueueStore } from "./uploadQueueStore";
import { useUploadQueue, type UploadQueue } from "./useUploadQueue";

const stubs = vi.hoisted(() => ({
  user: { id: 7 },
  md5: vi.fn<(file: File, isCancelled?: () => boolean) => Promise<string>>(),
  exists: vi.fn<(url: string) => Promise<unknown>>(),
  post: vi.fn<(endpoint: string, data?: unknown) => Promise<unknown>>(),
  uploadChunk: vi.fn<(opts: { form_data: FormData; offset: number; chunk_size: number }) => Promise<unknown>>(),
  uploadFinished: vi.fn<(opts: { formData: FormData; shouldInvalidate: boolean }) => Promise<unknown>>(),
  pageLoads: [] as string[],
}));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => () => {} }));
vi.mock("../../api_client/pageLoad", () => ({ loadPage: (url: string) => stubs.pageLoads.push(url) }));
vi.mock("../../api_client/api", () => ({
  apiClient: {
    get: stubs.exists,
    request: (url: string) => stubs.exists(url),
    patch: vi.fn<() => Promise<unknown>>(),
    post: stubs.post,
  },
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
let signIn = (_username: string) => {};

function Tab() {
  shown = useUploadQueue(store);
  const { mutate } = useLoginMutation({ navigateOnSuccess: false });
  useEffect(() => {
    signIn = username => mutate({ username, password: "secret" });
  }, [mutate]);
  return null;
}

let root: Root;
let releaseChunk = () => {};
const tick = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const settle = async () => {
  for (let i = 0; i < 50 && defined(shown).isUploading; i += 1) await tick();
};
const file = (name: string, bytes: number) => new File([new Uint8Array(bytes)], name, { type: "image/jpeg" });
const sentUsers = () => stubs.uploadChunk.mock.calls.map(([opts]) => opts.form_data.get("user"));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(async () => {
  vi.clearAllMocks();
  stubs.user = { id: 7 };
  stubs.pageLoads.length = 0;
  stubs.md5.mockImplementation(async f => `md5-${f.name}`);
  stubs.exists.mockResolvedValue({ exists: false });
  stubs.post.mockImplementation(async (_endpoint, data) => {
    const username = typeof data === "object" && data !== null && "username" in data ? String(data.username) : "";
    return { access: `access-${username}`, refresh: `refresh-${username}` };
  });
  stubs.uploadChunk.mockImplementation(async opts => ({ upload_id: "u1", offset: opts.offset + opts.chunk_size }));
  stubs.uploadChunk.mockImplementationOnce(
    opts =>
      new Promise(resolve => {
        releaseChunk = () => resolve({ upload_id: "u1", offset: opts.offset + opts.chunk_size });
      })
  );
  stubs.uploadFinished.mockResolvedValue({ job_id: "j1", photo_id: "p1" });
  store = createQueueStore();
  onTestFinished(clearAtSessionBoundary(store));
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Tab />
      </QueryClientProvider>
    );
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  clearAuthCookies();
});

const uploadAsAlice = async () => {
  setAuthCookie("access", "access-alice");
  setAuthCookie("refresh", `refresh-alice-${Date.now()}-${Math.random()}`);
  await act(async () => {
    defined(shown).start([file("alice-big.jpg", 2_500_000), file("alice-next.jpg", 10)]);
  });
  await tick();
  expect(defined(shown).items.map(i => i.status)).toEqual(["uploading", "pending"]);
  return defined(shown).items.map(i => i.id);
};

const signInAsBobAndUpload = async (aliceIds: string[]) => {
  stubs.user = { id: 8 };
  await act(async () => {
    signIn("bob");
  });
  await tick();
  expect(defined(shown).items).toEqual([]);

  await act(async () => {
    defined(shown).retry(aliceIds);
  });
  expect(defined(shown).items).toEqual([]);
  expect(defined(shown).isUploading).toBe(false);

  await act(async () => {
    defined(shown).start([file("bob.jpg", 10)]);
  });
  await settle();
  expect(defined(shown).items.map(i => [i.file.name, i.status])).toEqual([["bob.jpg", "done"]]);
};

describe("the upload queue across a change of user in one tab", () => {
  it("is cleared at logout, sends nothing more of the old user's files, and starts empty for the next user", async () => {
    const aliceIds = await uploadAsAlice();

    await act(async () => {
      beginLogout();
      clearAuthCookies();
    });
    expect(defined(shown).items).toEqual([]);
    expect(defined(shown).isUploading).toBe(false);

    await act(async () => {
      releaseChunk();
    });
    await settle();
    expect(stubs.uploadChunk).toHaveBeenCalledTimes(1);
    expect(stubs.uploadFinished).not.toHaveBeenCalled();

    await signInAsBobAndUpload(aliceIds);

    expect(sentUsers()).toEqual(["7", "8"]);
    expect(stubs.uploadFinished).toHaveBeenCalledTimes(1);
    expect(defined(stubs.uploadFinished.mock.calls[0])[0].formData.get("user")).toBe("8");
  });

  it("is cleared when the session runs out and the user stays on Leave site?, before another user signs in", async () => {
    const aliceIds = await uploadAsAlice();

    await act(async () => {
      await expireSession(async () => {}, getAuthCookie("refresh") ?? null);
    });
    expect(stubs.pageLoads).toHaveLength(1);
    expect(defined(shown).items).toEqual([]);

    await act(async () => {
      releaseChunk();
    });
    await settle();
    expect(stubs.uploadChunk).toHaveBeenCalledTimes(1);

    await signInAsBobAndUpload(aliceIds);

    expect(sentUsers()).toEqual(["7", "8"]);
  });

  it("is cleared by a sign-in even when no logout was seen in this tab", async () => {
    const aliceIds = await uploadAsAlice();
    stubs.user = { id: 8 };
    await act(async () => {
      signIn("bob");
    });
    await tick();
    expect(defined(shown).items).toEqual([]);

    await act(async () => {
      releaseChunk();
    });
    await settle();
    expect(stubs.uploadChunk).toHaveBeenCalledTimes(1);

    await signInAsBobAndUpload(aliceIds);

    expect(sentUsers()).toEqual(["7", "8"]);
  });
});
