import type {
  IncompletePersonFaceListRequest,
  NameSuggestionListRequest,
  PersonFaceListRequest,
} from "@librephotos/api-client";
import { faceKeys } from "@librephotos/api-client";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "../../../api_client/api";
import type { CompletePersonFaceList, PersonFaceList } from "../../../api_client/faces";
import { defined } from "../../../util/defined.test-utils";
import { FacesTab, type FacesPersonOrder } from "../facesTab";
import { useFaceDataFetching } from "./useFaceDataFetching";
import type { FaceGroupPage } from "./useFaceDataFetching";

// The part of useFetchIncompleteFacesQuery's result the hook reads
type IncompleteFacesResult = { data: CompletePersonFaceList | undefined; isFetching: boolean };
type SharedNamesResult = IncompleteFacesResult & { isError: boolean; refetch: () => Promise<unknown> };
const NO_SHARED_NAMES: SharedNamesResult = {
  data: [],
  isFetching: false,
  isError: false,
  refetch: async () => undefined,
};

const stubs = vi.hoisted(() => ({
  fetchFaces: vi.fn<(params: PersonFaceListRequest) => Promise<PersonFaceList>>(),
  incomplete: vi.fn<(request: IncompletePersonFaceListRequest) => IncompleteFacesResult>(),
  sharedNames: vi.fn<(request: NameSuggestionListRequest, enabled: boolean) => SharedNamesResult>(),
}));

vi.mock("../../../api_client/faces", async importOriginal => {
  const actual = await importOriginal<typeof import("../../../api_client/faces")>();
  return {
    ...actual,
    fetchFaces: stubs.fetchFaces,
    useFetchIncompleteFacesQuery: stubs.incomplete,
    useFetchSharedNamesQuery: stubs.sharedNames,
  };
});

const PERSON_ID = 42;
const INFERRED_PARAMS: IncompletePersonFaceListRequest = {
  inferred: true,
  method: "clustering",
  orderBy: "confidence",
  minConfidence: 0,
  sharedNames: true,
};
const INFERRED_KEY = faceKeys.incompleteList(INFERRED_PARAMS);

type Group = FaceGroupPage;

const page = (n: number): Group => ({
  page: n,
  person: PERSON_ID,
  inferred: true,
  method: "clustering",
  deleted: false,
});

const placeholders = (count: number): PersonFaceList =>
  Array.from({ length: count }, (_, id) => ({
    id,
    image: null,
    face_url: null,
    photo: "",
    person_label_probability: 1,
    person: PERSON_ID,
    isTemp: true,
  }));

let isFetchingLists = false;

/** Seed the incomplete-faces cache the way a fresh list response would. */
const seedPerson = (faceCount: number) => {
  queryClient.setQueryData<CompletePersonFaceList>(INFERRED_KEY, [
    { id: PERSON_ID, name: "Unknown 7", face_count: faceCount, kind: "CLUSTER", faces: placeholders(faceCount) },
  ]);
};

/** The first face of the seeded person, as the cache holds it now. */
const firstCachedFace = () => {
  const people = queryClient.getQueryData<CompletePersonFaceList>(INFERRED_KEY);
  if (!people?.length) throw new Error("no person in the incomplete-faces cache");
  return defined(people[0]?.faces[0], "the first cached face");
};

let root: Root;
let container: HTMLDivElement;

let lists: ReturnType<typeof useFaceDataFetching>["lists"] | undefined;
let requestViewerPages: ReturnType<typeof useFaceDataFetching>["requestViewerPages"] | undefined;

function Harness({ groups, personOrder, person }: { groups: Group[]; personOrder: FacesPersonOrder; person?: number }) {
  const fetching = useFaceDataFetching(
    groups,
    FacesTab.enum.inferred,
    "clustering",
    "confidence",
    0,
    personOrder,
    undefined,
    person
  );
  lists = fetching.lists;
  requestViewerPages = fetching.requestViewerPages;
  return null;
}

const render = async (groups: Group[], personOrder: FacesPersonOrder = "name", person?: number) => {
  await act(async () => {
    root.render(<Harness groups={groups} personOrder={personOrder} person={person} />);
  });
  await act(async () => {
    await Promise.resolve();
  });
};

beforeEach(() => {
  // Tells React that act() is in charge of flushing here
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  isFetchingLists = false;
  stubs.incomplete.mockImplementation(request =>
    request.inferred
      ? { data: queryClient.getQueryData<CompletePersonFaceList>(INFERRED_KEY), isFetching: isFetchingLists }
      : { data: [], isFetching: isFetchingLists }
  );
  stubs.sharedNames.mockImplementation(() => NO_SHARED_NAMES);
  stubs.fetchFaces.mockReset();
  stubs.fetchFaces.mockImplementation(({ page: requested }) =>
    Promise.resolve(
      Array.from({ length: 100 }, (_, i) => ({
        id: (requested - 1) * 100 + i + 1000,
        image: "img",
        face_url: "url",
        photo: "hash",
        person_label_probability: 1,
      }))
    )
  );
  queryClient.clear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});

describe("useFaceDataFetching", () => {
  it("does not request a page past the end of a person that shrank", async () => {
    // The user pushed most of this cluster back to "Unknown - Other", so the
    // refreshed list holds a single page. The grid still carries the page 2 it
    // worked out from the old count; asking for it returns 404 "Invalid page".
    seedPerson(30);

    await render([page(2)]);

    expect(stubs.fetchFaces).not.toHaveBeenCalled();
  });

  it("does not request faces for a person that is gone from the list", async () => {
    seedPerson(150);
    queryClient.setQueryData(INFERRED_KEY, []);

    await render([page(1)]);

    expect(stubs.fetchFaces).not.toHaveBeenCalled();
  });

  it("still requests the pages that are inside the person", async () => {
    seedPerson(150);

    await render([page(1), page(2)]);

    expect(stubs.fetchFaces).toHaveBeenCalledTimes(2);
    expect(firstCachedFace().isTemp).toBeUndefined();
  });

  it("reloads the pages on screen after a tagging mutation refreshed the list", async () => {
    seedPerson(150);
    const groups = [page(1)];
    await render(groups);
    expect(stubs.fetchFaces).toHaveBeenCalledTimes(1);

    // What a tagging mutation does: invalidate the face pages, then refetch the
    // incomplete list, which comes back as placeholders again.
    await act(async () => {
      void queryClient.invalidateQueries({ queryKey: faceKeys.personFaces() });
      seedPerson(150);
      isFetchingLists = true;
    });
    await render(groups);
    await act(async () => {
      isFetchingLists = false;
    });
    await render(groups);

    expect(stubs.fetchFaces).toHaveBeenCalledTimes(2);
    expect(firstCachedFace().isTemp).toBeUndefined();
  });

  it("does not reload a page whose faces are loaded", async () => {
    seedPerson(150);
    await render([page(1)]);
    expect(stubs.fetchFaces).toHaveBeenCalledTimes(1);

    // A face edit marks the pages stale but keeps the loaded faces in the list (faceListCache)
    await act(async () => {
      void queryClient.invalidateQueries({ queryKey: faceKeys.personFaces(), refetchType: "none" });
    });
    await render([page(1)]);

    expect(stubs.fetchFaces).toHaveBeenCalledTimes(1);
  });

  it("drops a page that lands after a face edit moved the faces", async () => {
    seedPerson(150);
    let answer: (faces: PersonFaceList) => void = () => {};
    stubs.fetchFaces.mockImplementationOnce(() => new Promise(resolve => (answer = resolve)));
    await render([page(2)]);

    // A face of page 1 was edited: page 2 starts one face later now
    await act(async () => {
      seedPerson(149);
    });
    await act(async () => {
      answer(Array.from({ length: 50 }, (_, i) => ({ id: 5000 + i, photo: "hash" })));
      await Promise.resolve();
    });

    const people = queryClient.getQueryData<CompletePersonFaceList>(INFERRED_KEY);
    expect(people?.[0]?.faces.some(face => !face.isTemp)).toBe(false);
  });

  it("keeps loading the page the photo viewer waits for when the grid asks for its pages again (#3265)", async () => {
    seedPerson(250);
    await render([page(1)]);
    let answer: (faces: PersonFaceList) => void = () => {};
    stubs.fetchFaces.mockImplementationOnce(() => new Promise(resolve => (answer = resolve)));

    await act(async () => defined(requestViewerPages)([page(3)]));
    await render([page(1)]);
    await act(async () => {
      answer(Array.from({ length: 50 }, (_, i) => ({ id: 7000 + i, photo: "hash" })));
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    const faces = queryClient.getQueryData<CompletePersonFaceList>(INFERRED_KEY)?.[0]?.faces ?? [];
    expect(faces[200]?.id).toBe(7000);
    expect(faces[249]?.isTemp).toBeUndefined();
  });

  it("orders the people by face count on a copy of the cached list (#764)", async () => {
    const cluster = (id: number, name: string, faceCount: number) => ({
      id,
      name,
      face_count: faceCount,
      kind: "CLUSTER",
      faces: placeholders(faceCount),
    });
    const cached = [cluster(1, "Unknown 001", 2), cluster(2, "Unknown 002", 9), cluster(3, "Unknown 003", 5)];
    queryClient.setQueryData<CompletePersonFaceList>(INFERRED_KEY, cached);

    await render([], "count");
    expect(lists?.inferred.map(person => person.id)).toEqual([2, 3, 1]);
    expect(queryClient.getQueryData<CompletePersonFaceList>(INFERRED_KEY)?.map(person => person.id)).toEqual([1, 2, 3]);

    await render([], "name");
    expect(lists?.inferred.map(person => person.id)).toEqual([1, 2, 3]);
  });

  it("shows one person's faces when a person page asked for them", async () => {
    const group = (id: number, name: string) => ({ id, name, face_count: 1, kind: "USER", faces: placeholders(1) });
    queryClient.setQueryData<CompletePersonFaceList>(INFERRED_KEY, [
      group(1, "Anna"),
      group(2, "Ben"),
      group(0, "Unknown - Other"),
    ]);

    await render([], "name", 2);
    expect(lists?.inferred.map(person => person.name)).toEqual(["Ben"]);
    // The Unknown tab is not a person's: it stays as it is
    expect(lists?.unknown.map(person => person.name)).toEqual(["Unknown - Other"]);
  });

  describe("with names someone shared", () => {
    const SHARED_ID = 900;
    const SHARED_KEY = faceKeys.nameSuggestionList({ method: "clustering", minConfidence: 0 });
    const ANNA = { id: 1, username: "anna", first_name: "Anna", last_name: "Keller" };

    beforeEach(() => {
      seedPerson(1);
      queryClient.setQueryData<CompletePersonFaceList>(SHARED_KEY, [
        {
          id: SHARED_ID,
          name: "Gerda",
          face_count: 3,
          kind: "SHARED_NAME",
          sharedName: { from: ANNA, existing: null },
          faces: placeholders(3).map(face => ({ ...face, person: SHARED_ID })),
        },
      ]);
      stubs.sharedNames.mockImplementation(() => ({
        ...NO_SHARED_NAMES,
        data: queryClient.getQueryData<CompletePersonFaceList>(SHARED_KEY),
      }));
    });

    it("puts them first and loads their faces by the shared name, never as a person of this account", async () => {
      await render([{ ...page(1), person: SHARED_ID }]);

      expect(lists?.inferred.map(group => group.id)).toEqual([SHARED_ID, PERSON_ID]);
      expect(stubs.fetchFaces).toHaveBeenCalledWith(
        expect.objectContaining({ suggestedName: SHARED_ID, sharedNames: true, inferred: true, minConfidence: 0 })
      );
      const cached = queryClient.getQueryData<CompletePersonFaceList>(SHARED_KEY);
      expect(cached?.[0]?.faces.map(face => face.isTemp)).toEqual([undefined, undefined, undefined]);
    });

    it("leaves them out when the page shows one person", async () => {
      await render([], "name", PERSON_ID);

      const suggested = stubs.incomplete.mock.calls.findLast(([request]) => request.inferred);
      expect(suggested?.[0].sharedNames).toBe(false);

      expect(lists?.inferred.map(group => group.id)).toEqual([PERSON_ID]);
      expect(stubs.sharedNames).toHaveBeenLastCalledWith({ method: "clustering", minConfidence: 0 }, false);
    });
  });
});
