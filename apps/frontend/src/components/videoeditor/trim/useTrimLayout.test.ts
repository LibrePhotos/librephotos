import { describe, expect, it } from "vitest";
import { trimLayoutOf } from "./useTrimLayout";

describe("trimLayoutOf", () => {
  it("puts a phone held sideways in the landscape layout, not the desktop one", () => {
    expect(trimLayoutOf(false, true)).toBe("landscape");
    expect(trimLayoutOf(true, false)).toBe("phone");
    expect(trimLayoutOf(true, true)).toBe("phone");
    expect(trimLayoutOf(false, false)).toBe("desktop");
  });
});
