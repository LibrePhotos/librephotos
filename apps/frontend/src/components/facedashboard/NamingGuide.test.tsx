import React from "react";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CompletePersonFace } from "../../api_client/faces/types";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { click, renderInMantine, setUpMantineDom } from "../modals/confirmModal.test-utils";
import type { FacesTabLists } from "./facesCounters";
import type { FacesTab } from "./facesTab";
import { NamingGuide, useNamingGuide } from "./NamingGuide";
import type { NamesFromOthers } from "./NamingGuide";

const group = (name: string, kind: CompletePersonFace["kind"]): CompletePersonFace => ({
  id: 1,
  name,
  kind,
  face_count: 0,
  faces: [],
});
const CLUSTER = group("Unknown 001", "CLUSTER");
const PERSON = group("Anna", "USER");
const REST = group("Unknown - Other", "Unknown - Other");
const lists = (found: Partial<FacesTabLists>): FacesTabLists => ({
  labeled: [],
  inferred: [],
  unknown: [],
  deleted: [],
  ...found,
});

type PageProps = Readonly<{ found?: Partial<FacesTabLists>; activeTab?: FacesTab; names?: NamesFromOthers }>;

function Page({ found = { inferred: [CLUSTER] }, activeTab = "inferred", names = "none" }: PageProps) {
  const guide = useNamingGuide();
  return (
    <>
      <button type="button" onClick={guide.show}>
        Explain
      </button>
      {guide.shownBeside(names) && <NamingGuide activeTab={activeTab} lists={lists(found)} onClose={guide.hide} />}
    </>
  );
}

const button = (container: HTMLElement, text: string) =>
  defined([...container.querySelectorAll("button")].find(candidate => candidate.textContent === text));

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});
beforeEach(() => localStorage.clear());

describe("the guide to naming people", () => {
  it("names the buttons and the tab as the page does", async () => {
    const { container } = await renderInMantine(<Page />);
    expect(container.textContent).toContain(
      'Under "Suggestions", choose "Add a name" where a group of faces has its name'
    );
    expect(container.textContent).toContain('Choose "Find more photos of these people"');
    expect(container.textContent).toContain('Look through "Suggestions"');
  });

  it("starts where the faces without a name are", async () => {
    const { container: rest } = await renderInMantine(<Page found={{ inferred: [PERSON], unknown: [REST] }} />);
    expect(rest.textContent).toContain('Under "Not recognised yet", choose the tag on a face ("Say who this is…")');
    expect(rest.textContent).not.toContain("Add a name");

    const everywhere = { inferred: [CLUSTER], unknown: [REST] };
    const { container: groups } = await renderInMantine(<Page found={everywhere} />);
    expect(groups.textContent).toContain('choose "Add a name" where a group of faces has its name');
    const { container: onTab } = await renderInMantine(<Page found={everywhere} activeTab="unknown" />);
    expect(onTab.textContent).toContain("choose the tag on a face");

    const { container: named } = await renderInMantine(<Page found={{ labeled: [PERSON] }} />);
    expect(named.querySelectorAll("li")).toHaveLength(2);
    expect(named.textContent).not.toContain("type who it is");
  });

  it("leaves the page to names from others, unless it is asked for", async () => {
    const { container: loading } = await renderInMantine(<Page names="loading" />);
    expect(loading.textContent).not.toContain("How naming people works");

    const { container } = await renderInMantine(<Page names="waiting" />);
    expect(container.textContent).not.toContain("How naming people works");
    await click(button(container, "Explain"));
    expect(container.textContent).toContain("How naming people works");
    await click(button(container, "Got it"));
    expect(container.textContent).not.toContain("How naming people works");
  });

  it("is shown once, and again when asked for", async () => {
    const { container: first } = await renderInMantine(<Page />);
    await click(button(first, "Got it"));
    expect(first.textContent).not.toContain("How naming people works");

    const { container: next } = await renderInMantine(<Page />);
    expect(next.textContent).not.toContain("How naming people works");
    await click(button(next, "Explain"));
    expect(next.textContent).toContain("How naming people works");
  });
});
