import { UNKNOWN_PERSON_NAME } from "@librephotos/api-client";
import { QueryClient, QueryClientProvider, useMutation } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { defined } from "../../../util/defined.test-utils";
import { useFaceActions } from "./useFaceActions";
import { useFaceSelection } from "./useFaceSelection";
import { useSelectedFaceActions } from "./useSelectedFaceActions";
import type { FaceCell, GridCell } from "./useVirtualizedGrid";

type Call = { request: unknown; resolve: () => void; reject: (error: Error) => void };
const calls = vi.hoisted(() => [] as Call[]);

vi.mock("../../../api_client/faces", () => {
  const useControlled = () =>
    useMutation({
      mutationFn: (request: unknown) =>
        new Promise<void>((resolve, reject) => {
          calls.push({ request, resolve, reject });
        }),
    });
  return {
    useDeleteFacesMutation: useControlled,
    useRestoreFacesMutation: useControlled,
    useSetFacesPersonLabelMutation: useControlled,
  };
});

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

const unmounts: (() => void)[] = [];
afterEach(() => {
  while (unmounts.length) defined(unmounts.pop())();
  calls.length = 0;
});

const face = (id: number): FaceCell => ({ id, image: `/${id}.jpg`, face_url: `/${id}.jpg`, photo: "p" });
const noRange = (): GridCell[] => [];
const click = { shiftKey: false };

function useDashboard() {
  const faceActions = useFaceActions();
  const selection = useFaceSelection(noRange, "unknown");
  const actions = useSelectedFaceActions(selection.selectedFaces, selection.dropFaces, faceActions, [], {
    accept: () => {},
    reject: () => {},
  });
  return { faceActions, selection, actions };
}

async function mount() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  let latest: ReturnType<typeof useDashboard> | undefined;
  function Host() {
    latest = useDashboard();
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Host />
      </QueryClientProvider>
    )
  );
  unmounts.push(() => act(() => root.unmount()));
  return () => defined(latest);
}

const answer = (index: number, ok: boolean) =>
  act(async () => {
    const call = defined(calls[index]);
    if (ok) call.resolve();
    else call.reject(new Error("refused"));
  });

describe("two face actions in flight from one mutation", () => {
  it("give the first face its buttons back when its request fails", async () => {
    const current = await mount();
    await act(async () => current().faceActions.actions.confirm(face(11), "Alice"));
    await act(async () => current().faceActions.actions.confirm(face(12), "Alice"));
    expect([...current().faceActions.pendingFaceIds].sort()).toEqual([11, 12]);

    await answer(0, false);
    await answer(1, true);

    expect(current().faceActions.pendingFaceIds.size).toBe(0);
  });

  it("end the first face's pending state when both succeed", async () => {
    const current = await mount();
    await act(async () => current().faceActions.actions.confirm(face(21), "Bob"));
    await act(async () => current().faceActions.actions.confirm(face(22), "Bob"));

    await answer(0, true);
    await answer(1, true);

    expect(current().faceActions.pendingFaceIds.size).toBe(0);
  });

  it("drop the faces a toolbar Label took from the selection, so a later Delete leaves them alone", async () => {
    const current = await mount();
    await act(async () => current().selection.handleCellClick(click, face(31)));
    await act(async () => current().selection.handleCellClick(click, face(32)));
    await act(async () => current().actions.label(current().selection.selectedFaces, "Alice"));
    await act(async () => current().actions.label([{ face_id: 41, face_url: null }], "Bob"));

    await answer(0, true);
    await answer(1, true);

    expect(current().selection.selectedFaces).toEqual([]);
    await act(async () => current().actions.deleteSelected());
    expect(calls).toHaveLength(2);
  });

  it("leave a pending face out of Not this person, Delete and Confirm all, so it is not answered twice", async () => {
    const current = await mount();
    await act(async () => current().selection.handleCellClick(click, face(51)));
    await act(async () => current().selection.handleCellClick(click, face(52)));
    await act(async () => current().faceActions.actions.confirm(face(51), "Alice"));

    await act(async () => current().actions.rejectSelected());
    await act(async () => current().actions.confirmFaces([51, 52, 53], "Alice"));
    await act(async () => current().actions.deleteSelected());

    expect(calls.map(call => call.request)).toEqual([
      { faceIds: [51], personName: "Alice" },
      { faceIds: [52], personName: UNKNOWN_PERSON_NAME },
      { faceIds: [53], personName: "Alice" },
    ]);
  });
});
