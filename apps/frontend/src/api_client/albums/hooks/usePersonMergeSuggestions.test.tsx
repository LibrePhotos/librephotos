import {
  albumKeys,
  ApiError,
  faceKeys,
  type PersonMergeResponse,
  type PersonMergeSuggestion,
  type PersonMergeSuggestionPerson,
} from "@librephotos/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "../../../util/defined.test-utils";
import {
  mergeSuggestedPairs,
  useDismissPersonMergeSuggestionMutation,
  useFetchPersonMergeSuggestionsQuery,
  useMergeSuggestedPeopleMutation,
} from "./usePersonMergeSuggestions";

const stubs = vi.hoisted(() => ({
  fetchPersonMergeSuggestions: vi.fn<(client: unknown, options: unknown) => Promise<PersonMergeSuggestion[]>>(),
  dismissPersonMergeSuggestion: vi.fn<(client: unknown, person: number, other: number) => Promise<void>>(),
  mergePerson: vi.fn<(client: unknown, target: number, source: number) => Promise<PersonMergeResponse>>(),
  mergeSuggestedPeopleToast: vi.fn<(merged: number, skipped: number, failed: number) => void>(),
}));

vi.mock("@librephotos/api-client", async importOriginal => {
  const original = await importOriginal<typeof import("@librephotos/api-client")>();
  return {
    ...original,
    endpoints: {
      ...original.endpoints,
      fetchPersonMergeSuggestions: stubs.fetchPersonMergeSuggestions,
      dismissPersonMergeSuggestion: stubs.dismissPersonMergeSuggestion,
      mergePerson: stubs.mergePerson,
    },
  };
});
vi.mock("../../../service/notifications", () => ({
  notification: { mergeSuggestedPeople: stubs.mergeSuggestedPeopleToast },
}));

const person = (id: number, name = ""): PersonMergeSuggestionPerson => ({
  id,
  name,
  kind: name ? "USER" : "CLUSTER",
  face_count: 3,
  face_url: "",
  sample_face_urls: [],
});
const pair = (target: number, source: number, similarity = 0.95): PersonMergeSuggestion => ({
  person: person(target, `P${target}`),
  other: person(source),
  similarity,
});
const MERGED: PersonMergeResponse = { moved: 3, photo_count: 2, write_queued: false };

let client: QueryClient;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } });
});

async function render<T>(useHook: () => T, action: (value: T) => Promise<unknown>) {
  const invalidate = vi.spyOn(client, "invalidateQueries");
  let value: T | undefined;
  function Harness() {
    value = useHook();
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>
    );
  });
  await act(async () => {
    await action(defined(value));
  });
  await act(async () => root.unmount());
  return invalidate.mock.calls.map(([filters]) => filters);
}

describe("mergeSuggestedPairs", () => {
  it("merges each pair in turn, the other person into the suggested one", async () => {
    stubs.mergePerson.mockResolvedValue(MERGED);
    expect(await mergeSuggestedPairs([pair(1, 2), pair(3, 4)])).toEqual({ merged: 2, skipped: 0, failed: 0 });
    expect(stubs.mergePerson.mock.calls.map(([, target, source]) => [target, source])).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  it("skips a pair whose person is already merged away", async () => {
    stubs.mergePerson.mockResolvedValue(MERGED);
    expect(await mergeSuggestedPairs([pair(1, 2), pair(2, 5), pair(6, 2)])).toEqual({
      merged: 1,
      skipped: 2,
      failed: 0,
    });
    expect(stubs.mergePerson).toHaveBeenCalledTimes(1);
  });

  it("skips a pair whose person is gone on the server and goes on", async () => {
    stubs.mergePerson
      .mockRejectedValueOnce(new ApiError(404, "/persons/1/merge/", "Not found"))
      .mockResolvedValueOnce(MERGED);
    expect(await mergeSuggestedPairs([pair(1, 2), pair(3, 4)])).toEqual({ merged: 1, skipped: 1, failed: 0 });
    expect(stubs.mergePerson).toHaveBeenCalledTimes(2);
  });

  it("counts a pair that fails and goes on", async () => {
    stubs.mergePerson
      .mockRejectedValueOnce(new ApiError(409, "/persons/1/merge/", "Conflict"))
      .mockRejectedValueOnce(new ApiError(500, "/persons/3/merge/", "Server error"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(MERGED);
    expect(await mergeSuggestedPairs([pair(1, 2), pair(3, 4), pair(5, 6), pair(7, 8)])).toEqual({
      merged: 1,
      skipped: 0,
      failed: 3,
    });
    expect(stubs.mergePerson).toHaveBeenCalledTimes(4);
  });

  it("does not skip the partner of a pair that failed", async () => {
    stubs.mergePerson
      .mockRejectedValueOnce(new ApiError(409, "/persons/1/merge/", "Conflict"))
      .mockResolvedValue(MERGED);
    expect(await mergeSuggestedPairs([pair(1, 2), pair(3, 2)])).toEqual({ merged: 1, skipped: 0, failed: 1 });
  });
});

describe("person merge suggestion hooks", () => {
  it("reads the suggestions for the filter, at most fifty", async () => {
    stubs.fetchPersonMergeSuggestions.mockResolvedValue([pair(1, 2)]);
    let data: PersonMergeSuggestion[] | undefined;
    await render(
      () => {
        data = useFetchPersonMergeSuggestionsQuery("named").data;
        return {};
      },
      () => vi.waitFor(() => expect(data).toHaveLength(1))
    );
    expect(stubs.fetchPersonMergeSuggestions).toHaveBeenCalledWith(expect.anything(), { people: "named", limit: 50 });
  });

  it("drops a dismissed pair from every cached list", async () => {
    stubs.dismissPersonMergeSuggestion.mockResolvedValue(undefined);
    client.setQueryData(albumKeys.personMergeSuggestions("all"), [pair(1, 2), pair(3, 4)]);
    client.setQueryData(albumKeys.personMergeSuggestions("named"), [pair(1, 2)]);
    await render(useDismissPersonMergeSuggestionMutation, mutation => mutation.mutateAsync(pair(1, 2)));

    expect(stubs.dismissPersonMergeSuggestion).toHaveBeenCalledWith(expect.anything(), 1, 2);
    expect(client.getQueryData(albumKeys.personMergeSuggestions("all"))).toEqual([pair(3, 4)]);
    expect(client.getQueryData(albumKeys.personMergeSuggestions("named"))).toEqual([]);
  });

  it("merges in bulk, says how many, and refreshes the people and the suggestions", async () => {
    stubs.mergePerson.mockResolvedValue(MERGED);
    const calls = await render(useMergeSuggestedPeopleMutation, mutation =>
      mutation.mutateAsync([pair(1, 2), pair(2, 3)])
    );

    expect(stubs.mergeSuggestedPeopleToast).toHaveBeenCalledWith(1, 1, 0);
    expect(calls).toContainEqual({ queryKey: albumKeys.peopleAlbums() });
    expect(calls).toContainEqual({ queryKey: faceKeys.personFaces() });
    expect(albumKeys.personMergeSuggestions("all").slice(0, albumKeys.peopleAlbums().length)).toEqual(
      albumKeys.peopleAlbums()
    );
  });
});
