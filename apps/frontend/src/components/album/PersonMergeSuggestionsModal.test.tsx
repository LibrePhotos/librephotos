import type {
  PersonKind,
  PersonMergeSuggestion,
  PersonMergeSuggestionPerson,
  PersonMergeSuggestionsFilter,
} from "@librephotos/api-client";
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MergeSuggestionPair,
  useDismissPersonMergeSuggestionMutation,
  useMergePersonMutation,
  useMergeSuggestedPeopleMutation,
} from "../../api_client/albums/hooks";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { PersonMergeSuggestionsModal } from "./PersonMergeSuggestionsModal";

type Dismiss = ReturnType<typeof useDismissPersonMergeSuggestionMutation>["mutate"];
type Bulk = ReturnType<typeof useMergeSuggestedPeopleMutation>["mutate"];
type Merge = ReturnType<typeof useMergePersonMutation>["mutate"];

const stubs = vi.hoisted(() => ({
  suggestions: vi.fn<(people: PersonMergeSuggestionsFilter) => PersonMergeSuggestion[]>(),
  dismiss: vi.fn<Dismiss>(),
  bulk: vi.fn<Bulk>(),
  merge: vi.fn<Merge>(),
}));

vi.mock("../../api_client/urls", () => ({ serverAddress: "" }));
vi.mock("../../api_client/albums/hooks", () => ({
  CONFIDENT_SIMILARITY: 0.9,
  mergeSuggestionKey: ({ person, other }: MergeSuggestionPair) => `${person.id}-${other.id}`,
  useFetchPersonMergeSuggestionsQuery: (people: PersonMergeSuggestionsFilter) => ({
    data: stubs.suggestions(people),
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: () => Promise.resolve(),
  }),
  useDismissPersonMergeSuggestionMutation: () => ({ mutate: stubs.dismiss, isPending: false }),
  useMergeSuggestedPeopleMutation: () => ({ mutate: stubs.bulk, isPending: false }),
  useMergePersonMutation: () => ({ mutate: stubs.merge, isPending: false }),
}));

const suggested = (
  id: number,
  name: string,
  faces: number,
  kind: PersonKind = "USER"
): PersonMergeSuggestionPerson => ({
  id,
  name,
  kind,
  face_count: faces,
  face_url: `/media/faces/${id}.jpg`,
  sample_face_urls: [`/media/faces/${id}.jpg`, `/media/faces/${id}b.jpg`],
});

const CONFIDENT: PersonMergeSuggestion = {
  person: suggested(1, "Anna", 40),
  other: suggested(2, "Unknown 0014", 5, "CLUSTER"),
  similarity: 0.95,
};
const DOUBTFUL: PersonMergeSuggestion = {
  person: suggested(3, "Ben", 12),
  other: suggested(4, "Benjamin", 7),
  similarity: 0.72,
};

let root: Root;
let container: HTMLDivElement;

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
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  vi.clearAllMocks();
  stubs.suggestions.mockReturnValue([CONFIDENT, DOUBTFUL]);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function renderDialog() {
  await act(async () => {
    root.render(
      <MantineProvider env="test">
        <PersonMergeSuggestionsModal opened onClose={() => {}} />
      </MantineProvider>
    );
  });
}

const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>("button"));
const findButton = (text: string) => buttons().find(el => el.textContent === text);
const click = (text: string) => act(async () => defined(findButton(text), `the ${text} button`).click());
const rows = () => Array.from(container.querySelectorAll<HTMLElement>("[data-testid=merge-suggestion]"));

describe("PersonMergeSuggestionsModal", () => {
  it("shows each pair side by side with its faces and how alike they are", async () => {
    await renderDialog();

    expect(rows()).toHaveLength(2);
    const first = defined(rows()[0]).textContent;
    expect(first).toContain("Anna");
    expect(first).toContain("40 faces");
    expect(first).toContain("Unnamed person 14");
    expect(first).not.toContain("Unknown");
    expect(first).toContain("95% alike");
    expect(defined(rows()[1]).textContent).toContain("72% alike");
    expect(defined(rows()[0]).querySelectorAll("img").length).toBeGreaterThanOrEqual(4);
  });

  it("asks for the people of the chosen filter", async () => {
    await renderDialog();
    expect(stubs.suggestions).toHaveBeenLastCalledWith("all");

    const named = defined(
      Array.from(container.querySelectorAll<HTMLInputElement>("input[type=radio]")).find(
        input => input.value === "named"
      ),
      "the Named segment"
    );
    await act(async () => named.click());

    expect(stubs.suggestions).toHaveBeenLastCalledWith("named");
  });

  it("marks a pair as not the same person", async () => {
    await renderDialog();
    await act(async () => defined(rows()[1]?.querySelectorAll("button")[0], "the dismiss button").click());

    expect(stubs.dismiss).toHaveBeenCalledWith(DOUBTFUL);
  });

  it("merges one pair, the other person into the suggested one, after a confirmation", async () => {
    await renderDialog();
    await act(async () => defined(rows()[0]?.querySelectorAll("button")[1], "the merge button").click());

    expect(document.body.textContent).toContain("Merge Unnamed person 14 into Anna?");
    expect(document.body.textContent).toContain(
      "The 5 faces of Unnamed person 14 become suggestions for Anna on the Faces page."
    );
    expect(document.body.textContent).not.toContain("move to");
    await click("Merge people");

    expect(stubs.merge).toHaveBeenCalledTimes(1);
    expect(defined(stubs.merge.mock.calls[0])[0]).toEqual({
      targetId: "1",
      targetName: "Anna",
      sourceId: "2",
      sourceName: "Unnamed person 14",
    });
  });

  it("says that a named person's faces move over", async () => {
    await renderDialog();
    await act(async () => defined(rows()[1]?.querySelectorAll("button")[1], "the merge button").click());

    expect(document.body.textContent).toContain("All 7 faces of Benjamin move to Ben.");
  });

  it("calls a person without a name an unnamed person", async () => {
    stubs.suggestions.mockReturnValue([{ ...CONFIDENT, person: suggested(1, " ", 40) }]);
    await renderDialog();

    expect(defined(rows()[0]).textContent).toContain("Unnamed person");
  });

  it("merges every confident pair after a confirmation", async () => {
    await renderDialog();
    await click("Merge 1 confident pair");

    expect(stubs.bulk).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Merge 1 pair of people?");
    await click("Merge 1 pair");

    expect(stubs.bulk).toHaveBeenCalledWith([CONFIDENT], expect.anything());
  });

  it("merges the selected pairs", async () => {
    await renderDialog();
    expect(defined(findButton("Merge 0 selected")).disabled).toBe(true);

    const checkboxes = container.querySelectorAll<HTMLInputElement>("input[type=checkbox]");
    await act(async () => defined(checkboxes[1]).click());
    await click("Merge 1 selected");
    await click("Merge 1 pair");

    expect(stubs.bulk).toHaveBeenCalledWith([DOUBTFUL], expect.anything());
  });

  it("asks for nothing while closed", async () => {
    await act(async () => {
      root.render(
        <MantineProvider env="test">
          <PersonMergeSuggestionsModal opened={false} onClose={() => {}} />
        </MantineProvider>
      );
    });

    expect(stubs.suggestions).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(0);
  });

  it("shows the first sample face when a person has no cover face", async () => {
    const coverless = { ...suggested(1, "Anna", 40), face_url: "", sample_face_urls: ["/media/faces/77.jpg"] };
    stubs.suggestions.mockReturnValue([{ ...CONFIDENT, person: coverless }]);
    await renderDialog();

    expect(defined(defined(rows()[0]).querySelector("img")).getAttribute("src")).toContain("77.jpg");
  });

  it("says so when nobody looks like anybody else", async () => {
    stubs.suggestions.mockReturnValue([]);
    await renderDialog();

    expect(rows()).toHaveLength(0);
    expect(container.textContent).toContain("No suggestions.");
    expect(defined(findButton("Merge all 0 confident pairs")).disabled).toBe(true);
  });
});
