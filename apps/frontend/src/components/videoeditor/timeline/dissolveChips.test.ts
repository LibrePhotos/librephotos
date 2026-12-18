import { describe, expect, it } from "vitest";
import { chipLook } from "./DissolveChips";

const cut = { has: false, selected: false, nearSelection: false, narrowest: 120 };

describe("dissolve chips", () => {
  it("show an add chip only on hover on the desktop and not at all on the phone", () => {
    expect(chipLook(cut, "desktop")).toBe("onHover");
    expect(chipLook(cut, "phone")).toBe("hidden");
  });

  it("show the add chip at the cuts of the selected clip", () => {
    expect(chipLook({ ...cut, nearSelection: true }, "phone")).toBe("shown");
  });

  it("keep a dissolve visible, but hide chips between narrow clips unless selected", () => {
    expect(chipLook({ ...cut, has: true }, "phone")).toBe("shown");
    expect(chipLook({ ...cut, has: true, narrowest: 20 }, "desktop")).toBe("hidden");
    expect(chipLook({ ...cut, has: true, narrowest: 20, selected: true }, "desktop")).toBe("shown");
  });
});
