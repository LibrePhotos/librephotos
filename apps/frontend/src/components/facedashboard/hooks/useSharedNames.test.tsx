import { endpoints } from "@librephotos/api-client";
import type { AcceptedNameSuggestion } from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../api_client/apiError";
import i18n from "../../../i18n";
import { defined } from "../../../util/defined.test-utils";
import { SharedNameDialog } from "../SharedNameDialog";
import { sharedGroup } from "../sharedNames.test-utils";
import { useFaceActions } from "./useFaceActions";
import { useSharedNames } from "./useSharedNames";

const stubs = vi.hoisted(() => ({
  people: vi.fn<() => { id: string; name: string; face_url: string; face_count: number }[]>(),
  added: vi.fn<(name: string, count: number, undo: () => Promise<unknown>, twins: number) => void>(),
  rejected: vi.fn<(name: string, count: number, undo: () => void) => void>(),
  gone: vi.fn<(name: string) => void>(),
}));

vi.mock("../../../api_client/albums/hooks", () => ({
  useFetchPeopleAlbumsQuery: () => ({ data: stubs.people() }),
}));
vi.mock("../../../service/notifications", () => ({
  notification: {
    addFacesToPerson: stubs.added,
    rejectSharedName: stubs.rejected,
    sharedNameGone: stubs.gone,
    restoreFaceLabels: () => {},
  },
}));

type Accept = typeof endpoints.acceptNameSuggestion;

const ANNA = { id: 7, name: "Anna" };
const accepted = (person: { id: number; name: string }, faceIds: number[]): AcceptedNameSuggestion => ({
  person,
  face_ids: faceIds,
  previous: faceIds.map(id => ({ id, person: null, cluster_person: null, classification_person: null })),
});
const nameTaken = () =>
  new ApiError("taken", 409, null, "", {
    errors: [{ field: "name", message: "taken", code: "name_taken", existing_person: ANNA }],
  });

let root: Root;
let container: HTMLDivElement;
let names: ReturnType<typeof useSharedNames> | undefined;
let pending: ReadonlySet<number> = new Set();
const spyOnAccept = () => vi.spyOn(endpoints, "acceptNameSuggestion");
let accept: ReturnType<typeof spyOnAccept>;
const dropFaces = vi.fn<(faceIds: readonly number[]) => void>();

function Host() {
  const faceActions = useFaceActions();
  names = useSharedNames(faceActions.track, dropFaces, { method: "classification", minConfidence: 0.5 });
  pending = faceActions.pendingFaceIds;
  return <SharedNameDialog dialog={names.dialog} />;
}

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

beforeEach(async () => {
  vi.clearAllMocks();
  stubs.people.mockReturnValue([]);
  accept = spyOnAccept();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MantineProvider env="test">
          <Host />
        </MantineProvider>
      </QueryClientProvider>
    )
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const answers = () => defined(names).answers;
const button = (text: string) =>
  defined(
    Array.from(document.body.querySelectorAll("button")).find(element => element.textContent === text),
    text
  );
const click = (text: string) => act(async () => button(text).click());
const dialogOpened = () => defined(names).dialog.opened;
const undoAdded = (call: number) => act(async () => defined(stubs.added.mock.calls[call])[2]());
const VIEW = { analysisMethod: "classification", minConfidence: 0.5 };
const choiceOf = (call: number) => defined<Parameters<Accept>>(accept.mock.calls[call])[2];

describe("answering a shared name", () => {
  it("names the faces at once when nobody here has that name", async () => {
    accept.mockResolvedValue(accepted({ id: 30, name: "Gerda" }, [1, 2, 3]));
    await act(async () => answers().accept(sharedGroup(50, "Gerda", 2), [1, 2]));

    expect(choiceOf(0)).toEqual({ faceIds: [1, 2], name: "Gerda", ...VIEW });
    expect(stubs.added).toHaveBeenCalledWith("Gerda", 2, expect.any(Function), 1);
    expect(dropFaces).toHaveBeenCalledWith([1, 2]);
    expect(pending.size).toBe(0);
    expect(dialogOpened()).toBe(false);
  });

  it("asks whether it is the same person first, and names nothing before the answer", async () => {
    accept.mockResolvedValue(accepted(ANNA, [1]));
    await act(async () => answers().accept(sharedGroup(50, "Anna", 1, ANNA), [1]));

    expect(accept).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("You already have someone called Anna");
    await click("Same person");
    expect(choiceOf(0)).toEqual({ faceIds: [1], personId: 7, ...VIEW });
  });

  it("takes another name for someone else", async () => {
    accept.mockResolvedValue(accepted({ id: 31, name: "Anna K." }, [1]));
    await act(async () => answers().accept(sharedGroup(50, "Anna", 1, ANNA), [1]));
    await click("Someone else");
    const input = defined(document.body.querySelector<HTMLInputElement>("input"));
    const setValue = defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set);
    await act(async () => {
      setValue.call(input, " Anna K. ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("Name 1 face");

    expect(choiceOf(0)).toEqual({ faceIds: [1], name: "Anna K.", ...VIEW });
  });

  it("asks when a name typed for the faces is already someone here", async () => {
    stubs.people.mockReturnValue([{ id: "7", name: "Anna", face_url: "", face_count: 3 }]);
    await act(async () => answers().rename(sharedGroup(50, "anna", 1), [1]));
    const input = defined(document.body.querySelector<HTMLInputElement>("input"));
    expect(input.value).toBe("");
    const setValue = defined(Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set);
    await act(async () => {
      setValue.call(input, "Anna");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("Name 1 face");

    expect(document.body.textContent).toContain("You already have someone called Anna");
    expect(document.activeElement?.textContent).toBe("Same person");
    expect(accept).not.toHaveBeenCalled();
  });

  it("fills in the name when only a person without faces has it", async () => {
    stubs.people.mockReturnValue([{ id: "7", name: "Anna", face_url: "", face_count: 0 }]);
    accept.mockResolvedValue(accepted(ANNA, [1]));
    await act(async () => answers().rename(sharedGroup(50, "Anna", 1), [1]));
    expect(defined(document.body.querySelector("input")).value).toBe("Anna");

    await click("Name 1 face");
    expect(choiceOf(0)).toEqual({ faceIds: [1], name: "Anna", ...VIEW });
  });

  it("asks when the server knows the name and this page did not", async () => {
    accept.mockRejectedValueOnce(nameTaken());
    await act(async () => answers().accept(sharedGroup(50, "Anna", 1), [1]));

    expect(dialogOpened()).toBe(true);
    expect(pending.size).toBe(0);
    expect(dropFaces).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("You already have someone called Anna");
  });

  it("goes on with the person the first Yes made, even when the second was clicked before the answer", async () => {
    const group = sharedGroup(50, "Gerda", 2);
    let answerFirst: (answer: AcceptedNameSuggestion) => void = () => {};
    accept.mockImplementationOnce(() => new Promise(resolve => (answerFirst = resolve)));
    accept.mockResolvedValueOnce(accepted({ id: 30, name: "Gerda" }, [2]));
    await act(async () => answers().accept(group, [1]));
    await act(async () => answers().accept(group, [2]));
    expect(accept).toHaveBeenCalledTimes(1);

    await act(async () => answerFirst(accepted({ id: 30, name: "Gerda" }, [1])));

    expect(choiceOf(1)).toEqual({ faceIds: [2], personId: 30, ...VIEW });
    expect(defined(names).chosen.get(50)).toEqual({ id: 30, name: "Gerda" });
  });

  it("does not ask about the person a Yes is just making, when the list knows them before the answer", async () => {
    const group = sharedGroup(50, "Anna", 2);
    const refreshed = { ...group, sharedName: { ...group.sharedName, existing: ANNA } };
    let answerFirst: (answer: AcceptedNameSuggestion) => void = () => {};
    accept.mockImplementationOnce(() => new Promise(resolve => (answerFirst = resolve)));
    accept.mockResolvedValueOnce(accepted(ANNA, [2]));
    await act(async () => answers().accept(group, [1]));
    await act(async () => answers().accept(refreshed, [2]));
    await act(async () => answerFirst(accepted(ANNA, [1])));

    expect(dialogOpened()).toBe(false);
    expect(choiceOf(1)).toEqual({ faceIds: [2], personId: ANNA.id, ...VIEW });
  });

  it("forgets a name typed for the faces when it is undone", async () => {
    const group = sharedGroup(50, "Gerda", 2);
    accept.mockResolvedValueOnce(accepted({ id: 31, name: "Oma" }, [1]));
    await act(async () => answers().rename(group, [1]));
    await act(async () => defined(names).dialog.nameAs("Oma"));
    expect(defined(names).chosen.get(50)?.name).toBe("Oma");
    vi.spyOn(endpoints, "restoreFaceLabels").mockResolvedValue({ restored_ids: [1], write_error: null });
    await undoAdded(0);

    expect(defined(names).chosen.size).toBe(0);
    expect(defined(names).leftovers.size).toBe(0);
    expect(defined(names).returned).toEqual({ groupId: 50 });
    accept.mockResolvedValueOnce(accepted({ id: 30, name: "Gerda" }, [1]));
    await act(async () => answers().accept(group, [1]));
    expect(choiceOf(1)).toEqual({ faceIds: [1], name: "Gerda", ...VIEW });
  });

  it("keeps the name while another answer with it still stands", async () => {
    const group = sharedGroup(50, "Gerda", 3);
    accept.mockResolvedValueOnce(accepted({ id: 30, name: "Gerda" }, [1]));
    accept.mockResolvedValueOnce(accepted({ id: 30, name: "Gerda" }, [2]));
    await act(async () => answers().accept(group, [1]));
    await act(async () => answers().accept(group, [2]));
    vi.spyOn(endpoints, "restoreFaceLabels").mockResolvedValue({ restored_ids: [1], write_error: null });
    await undoAdded(1);
    expect(defined(names).chosen.get(50)?.id).toBe(30);

    await undoAdded(0);
    expect(defined(names).chosen.size).toBe(0);
  });

  it("goes back to the person an undone Yes made, without asking whether it is the same one", async () => {
    const group = sharedGroup(50, "Gerda", 1);
    accept.mockResolvedValue(accepted({ id: 30, name: "Gerda" }, [1]));
    await act(async () => answers().accept(group, [1]));
    vi.spyOn(endpoints, "restoreFaceLabels").mockResolvedValue({ restored_ids: [1], write_error: null });
    await undoAdded(0);
    expect(defined(names).leftovers.get(50)?.id).toBe(30);

    await act(async () => answers().accept(group, [1]));
    expect(dialogOpened()).toBe(false);
    expect(choiceOf(1)).toEqual({ faceIds: [1], personId: 30, ...VIEW });
  });

  it("keeps the name when the undo did not work", async () => {
    accept.mockResolvedValueOnce(accepted({ id: 30, name: "Gerda" }, [1]));
    await act(async () => answers().accept(sharedGroup(50, "Gerda", 1), [1]));
    vi.spyOn(endpoints, "restoreFaceLabels").mockRejectedValue(new ApiError("down", 500));
    await act(async () => expect(defined(stubs.added.mock.calls[0])[2]()).rejects.toThrow("down"));

    expect(defined(names).chosen.get(50)?.id).toBe(30);
  });

  it("offers Undo after a No, for the faces the server took", async () => {
    const reject = vi.spyOn(endpoints, "rejectNameSuggestion").mockResolvedValue({ face_ids: [1, 2] });
    const restore = vi.spyOn(endpoints, "restoreNameSuggestion").mockResolvedValue({ face_ids: [1, 2] });
    await act(async () => answers().reject(sharedGroup(50, "Gerda", 2), [1, 2]));

    expect(reject.mock.calls[0]?.slice(1)).toEqual([50, { faceIds: [1, 2], ...VIEW }]);
    const [name, count, undo] = defined(stubs.rejected.mock.calls[0]);
    expect([name, count]).toEqual(["Gerda", 2]);
    await act(async () => undo());
    expect(restore.mock.calls[0]?.slice(1)).toEqual([50, [1, 2]]);
    expect(defined(names).returned).toEqual({ groupId: 50 });
  });

  it("says so when the name is not shared any more, and forgets whom it went to", async () => {
    const group = sharedGroup(50, "Gerda", 2);
    accept.mockResolvedValueOnce(accepted({ id: 30, name: "Gerda" }, [1]));
    await act(async () => answers().accept(group, [1]));
    accept.mockRejectedValueOnce(new ApiError("gone", 404));
    await act(async () => answers().accept(group, [2]));

    expect(stubs.gone).toHaveBeenCalledWith("Gerda");
    expect(defined(names).chosen.size).toBe(0);
    expect(dialogOpened()).toBe(false);
  });
});
