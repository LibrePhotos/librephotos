import { MantineProvider } from "@mantine/core";
import type { UseNavigateResult } from "@tanstack/react-router";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { useDeleteFacesMutation, useSetFacesPersonLabelMutation } from "../../api_client/faces";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { faceMenuItem } from "./faceMenu.test-utils";
import { PersonDetail } from "./PersonDetailComponent";

type SetFacesPersonLabel = ReturnType<typeof useSetFacesPersonLabelMutation>["mutate"];
type DeleteFaces = ReturnType<typeof useDeleteFacesMutation>["mutate"];

const stubs = vi.hoisted(() => ({
  setFacesPersonLabel: vi.fn<SetFacesPersonLabel>(),
  deleteFaces: vi.fn<DeleteFaces>(),
  navigate: vi.fn<UseNavigateResult<string>>(),
  notThisPerson: vi.fn<(faceId: number) => void>(),
}));

vi.mock("../../api_client/urls", () => ({ serverAddress: "" }));
vi.mock("../../service/notifications", () => ({ notification: new Proxy({}, { get: () => () => {} }) }));
vi.mock("../../api_client/faces", () => ({
  useSetFacesPersonLabelMutation: () => ({ mutate: stubs.setFacesPersonLabel }),
  useDeleteFacesMutation: () => ({ mutate: stubs.deleteFaces }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => stubs.navigate,
  getRouteApi: () => ({ useSearch: () => ({}) }),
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

beforeEach(() => {
  document.body.innerHTML = "";
  stubs.setFacesPersonLabel.mockReset();
  stubs.deleteFaces.mockReset();
  stubs.navigate.mockReset();
  stubs.notThisPerson.mockReset();
});

const location = { top: 10, bottom: 100, left: 20, right: 90 };
const suggested = {
  name: "Alice",
  type: "classification",
  probability: 0.8,
  location,
  face_url: "/f/2.jpg",
  face_id: 2,
};
const confirmed = { ...suggested, type: "user", probability: 1, face_id: 3 };
const cluster = { ...suggested, name: "Unknown 001", type: "cluster", probability: 0.6, face_id: 4 };
const unnamed = { ...suggested, name: "", type: "", probability: 0, face_id: 5 };

async function renderFace(person: typeof suggested, isPublic = false) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider env="test">
        <PersonDetail
          person={person}
          isPublic={isPublic}
          setFaceLocation={() => {}}
          onPersonEdit={() => {}}
          notThisPerson={stubs.notThisPerson}
        />
      </MantineProvider>
    );
  });
  return container;
}

const button = (container: HTMLElement, label: string) =>
  container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

async function press(element: HTMLElement) {
  await act(async () => {
    element.click();
  });
}

describe("a suggested face in the photo's People list", () => {
  it("is answered yes in one click, under its suggested name", async () => {
    const container = await renderFace(suggested);

    await press(defined(button(container, "Confirm as Alice")));

    expect(stubs.setFacesPersonLabel).toHaveBeenCalledWith({ faceIds: [2], personName: "Alice" });
  });

  it("is answered no in one click", async () => {
    const container = await renderFace(suggested);

    await press(defined(button(container, "Not Alice")));

    expect(stubs.notThisPerson).toHaveBeenCalledWith(2);
    expect(stubs.setFacesPersonLabel).not.toHaveBeenCalled();
  });

  it("stays on the photo whichever answer is given", async () => {
    const container = await renderFace(suggested);

    await press(defined(button(container, "Confirm as Alice")));
    await press(defined(button(container, "Not Alice")));

    expect(stubs.navigate).not.toHaveBeenCalled();
  });

  it("keeps both answers in its ⋮ too, for whoever looks there", async () => {
    const container = await renderFace(suggested);

    await press(await faceMenuItem(container, "Confirm as Alice"));

    expect(stubs.setFacesPersonLabel).toHaveBeenCalledWith({ faceIds: [2], personName: "Alice" });
    expect(await faceMenuItem(container, "Not Alice")).toBeTruthy();
  });

  it("puts its confidence dot by the name, not on the crop under the ⋮", async () => {
    const container = await renderFace(suggested);
    const name = defined(container.querySelector('span[title="Alice"]'));

    expect(name.previousElementSibling?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector(".mantine-Indicator-root")).toBeNull();
  });
});

describe("faces with nothing to answer", () => {
  it("a face the owner named has no ✓ or ✕ and no dot", async () => {
    const container = await renderFace(confirmed);
    const name = defined(container.querySelector('span[title="Alice"]'));

    expect(button(container, "Confirm as Alice")).toBeNull();
    expect(button(container, "Not Alice")).toBeNull();
    expect(name.previousElementSibling).toBeNull();
  });

  it("a cluster's face keeps its dot but offers no yes: there is no person by that name", async () => {
    const container = await renderFace(cluster);
    const name = defined(container.querySelector('span[title="Unnamed person 1"]'));

    expect(name.previousElementSibling?.getAttribute("aria-hidden")).toBe("true");
    expect(button(container, "Confirm as Unnamed person 1")).toBeNull();
    expect(button(container, "Not Unnamed person 1")).toBeNull();
  });

  it("an unnamed face has neither", async () => {
    const container = await renderFace(unnamed);

    expect(container.textContent).toContain("Who is this?");
    expect(container.querySelector('button[aria-label^="Confirm as"]')).toBeNull();
    expect(container.querySelector('button[aria-label^="Not "]')).toBeNull();
  });

  it("a public page's visitor cannot answer", async () => {
    const container = await renderFace(suggested, true);

    expect(button(container, "Confirm as Alice")).toBeNull();
    expect(button(container, "Not Alice")).toBeNull();
  });
});
