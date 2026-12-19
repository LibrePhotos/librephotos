import { systemShowsCopyNotice } from "./useCopyText";

describe("systemShowsCopyNotice", () => {
  it("leaves the notice to Android 13 and later", () => {
    expect(systemShowsCopyNotice("android", 33)).toBe(true);
    expect(systemShowsCopyNotice("android", 34)).toBe(true);
    expect(systemShowsCopyNotice("android", 32)).toBe(false);
    expect(systemShowsCopyNotice("ios", "18.0")).toBe(false);
  });
});
