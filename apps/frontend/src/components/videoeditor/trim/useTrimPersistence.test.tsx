import { ApiClientProvider, createApiClient, photoKeys } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../api_client/apiError";
import { useTrimPersistence, type TrimPersistence } from "./useTrimPersistence";

const PHOTO_ID = "4f1c2d3e-0000-4000-8000-000000000002";
const RANGE = { start: 1.5, end: 6, exact: false };
const API = createApiClient({
  baseUrl: "",
  tokens: { getAccessToken: () => null, getRefreshToken: () => null, setAccessToken: () => {}, clearTokens: () => {} },
});

const stubs = vi.hoisted(() => ({
  save: vi.fn<(client: unknown, id: string, body: { base_version: number }) => Promise<unknown>>(),
  remove: vi.fn<(client: unknown, id: string) => Promise<unknown>>(),
  success: vi.fn<(message: string) => void>(),
  failure: vi.fn<(error: unknown) => void>(),
}));

vi.mock("@librephotos/api-client", async importOriginal => {
  const actual = await importOriginal<typeof import("@librephotos/api-client")>();
  return { ...actual, endpoints: { ...actual.endpoints, savePhotoTrim: stubs.save, deletePhotoTrim: stubs.remove } };
});
vi.mock("../../../service/notifications", () => ({ notification: { success: stubs.success } }));
vi.mock("../../../api_client/mutationErrors", () => ({ reportSaveFailure: stubs.failure }));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.clearAllMocks();
});

function trimAt(version: number) {
  return { photo_id: PHOTO_ID, ...RANGE, version, rendition: "pending", duration: 10 };
}

function movedOn(version: number) {
  return new ApiError("Conflict", 409, "Saved elsewhere", "edit_moved_on", {
    errors: [{ code: "edit_moved_on", version: String(version) }],
  });
}

async function renderPersistence(baseVersion = 2) {
  const result: { current?: TrimPersistence } = {};
  const onSaved = vi.fn<(range: unknown) => void>();
  const onDone = vi.fn<() => void>();
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  function Probe() {
    result.current = useTrimPersistence({ photoId: PHOTO_ID, baseVersion, onSaved, onDone });
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(
      <ApiClientProvider client={API}>
        <QueryClientProvider client={client}>
          <Probe />
        </QueryClientProvider>
      </ApiClientProvider>
    );
  });
  const current = () => {
    if (!result.current) throw new Error("not rendered");
    return result.current;
  };
  return { current, client, onSaved, onDone };
}

const bases = () => stubs.save.mock.calls.map(([, , body]) => body.base_version);

describe("useTrimPersistence", () => {
  it("saves on the version it opened on, then on the one the server answered", async () => {
    stubs.save.mockResolvedValueOnce(trimAt(3)).mockResolvedValueOnce(trimAt(4));
    const { current, client, onSaved, onDone } = await renderPersistence(2);

    await act(async () => current().save(RANGE, () => {}));
    await act(async () => current().save(RANGE));

    expect(bases()).toEqual([2, 3]);
    expect(onSaved).toHaveBeenCalledWith(RANGE);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(client.getQueryData(photoKeys.trim(PHOTO_ID))).toMatchObject({ version: 4 });
  });

  it("asks on a trim saved elsewhere and replaces it on the version the server named", async () => {
    stubs.save.mockRejectedValueOnce(movedOn(7)).mockResolvedValueOnce(trimAt(8));
    const { current, onSaved, onDone } = await renderPersistence(2);

    await act(async () => current().save(RANGE));
    expect(current().conflictAsked).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();
    expect(stubs.failure).not.toHaveBeenCalled();

    await act(async () => current().overwrite());
    expect(bases()).toEqual([2, 7]);
    expect(current().conflictAsked).toBe(false);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("keeps its own base when the user keeps editing", async () => {
    stubs.save.mockRejectedValueOnce(movedOn(7)).mockRejectedValueOnce(movedOn(7));
    const { current } = await renderPersistence(2);

    await act(async () => current().save(RANGE));
    await act(async () => current().keepEditing());
    await act(async () => current().save(RANGE));

    expect(bases()).toEqual([2, 2]);
  });

  it("reports other failures instead of asking", async () => {
    stubs.save.mockRejectedValueOnce(new ApiError("Bad Request", 400, "Too short"));
    const { current } = await renderPersistence(2);

    await act(async () => current().save(RANGE));

    expect(current().conflictAsked).toBe(false);
    expect(stubs.failure).toHaveBeenCalledTimes(1);
  });

  it("reverts to the whole video", async () => {
    stubs.remove.mockResolvedValueOnce(undefined);
    const { current, onSaved, onDone } = await renderPersistence(2);

    await act(async () => current().revert());

    expect(stubs.remove).toHaveBeenCalledWith(API, PHOTO_ID);
    expect(onSaved).toHaveBeenCalledWith(null);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
