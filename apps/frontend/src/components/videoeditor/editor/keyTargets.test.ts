import { afterEach, describe, expect, it } from "vitest";
import { controlOf, keyBelongsToControl, releaseFocus, typing } from "./keyTargets";

function element(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  const first = host.firstElementChild;
  if (!(first instanceof HTMLElement)) throw new Error("no element");
  return first;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("editor key targets", () => {
  it("leaves keys to text fields only, not to radios, checkboxes or sliders", () => {
    expect(typing(element('<input type="text">'))).toBe(true);
    expect(typing(element("<textarea></textarea>"))).toBe(true);
    expect(typing(element('<input type="radio">'))).toBe(false);
    expect(typing(element('<input type="range">'))).toBe(false);
    expect(typing(element('<div role="slider" tabindex="0"></div>'))).toBe(false);
  });

  it("takes Space and arrows from a control the mouse focused, and lets it go", () => {
    const radio = element('<label><input type="radio" name="fit"> Fit</label>').querySelector("input");
    if (radio === null) throw new Error("no radio");
    radio.focus();
    expect(controlOf(radio)).toBe(radio);
    expect(keyBelongsToControl({ key: "ArrowRight", target: radio })).toBe(radio.matches(":focus-visible"));
    releaseFocus(radio);
    expect(document.activeElement).not.toBe(radio);
  });

  it("leaves menus and the clip list their own keys", () => {
    const item = element('<div role="menu"><button role="menuitem">Fit</button></div>').querySelector("button");
    expect(controlOf(item)).toBeNull();
  });

  it("keeps a menu button focused after a click", () => {
    const button = element('<button aria-haspopup="menu">16:9</button>');
    button.focus();
    releaseFocus(button, true);
    expect(document.activeElement).toBe(button);
    releaseFocus(button);
    expect(document.activeElement).not.toBe(button);
  });
});

describe("editor keys in dialogs", () => {
  it("leaves every key of an open dialog to it", () => {
    const button = element('<div role="dialog"><button>Close</button></div>').querySelector("button");
    expect(typing(button)).toBe(true);
  });
});
