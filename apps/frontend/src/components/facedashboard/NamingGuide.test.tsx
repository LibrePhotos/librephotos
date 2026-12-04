import React from "react";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { click, renderInMantine, setUpMantineDom } from "../modals/confirmModal.test-utils";
import { NamingGuide, useNamingGuide } from "./NamingGuide";

function Page() {
  const guide = useNamingGuide();
  return (
    <>
      <button type="button" onClick={guide.show}>
        Explain
      </button>
      {guide.shown && <NamingGuide onClose={guide.hide} />}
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
    expect(container.textContent).toContain('Choose "Add a name" under a face');
    expect(container.textContent).toContain('Choose "Find more photos of these people"');
    expect(container.textContent).toContain('Look through "Suggestions"');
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
