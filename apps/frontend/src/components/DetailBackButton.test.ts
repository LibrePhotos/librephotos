import { describe, expect, it } from "vitest";
import { isDetailPath, parentOf } from "./DetailBackButton";

describe("parentOf", () => {
  it.each([
    ["/sharing/byme/photos", "/sharing"],
    ["/sharing/library/2", "/sharing"],
    ["/sharing/withme/people/3", "/sharing/withme/people"],
    ["/sharing/withme/places/Paris", "/sharing/withme/places"],
    ["/album/events/5", "/album/events"],
    ["/album/places/mine/3", "/album/places"],
    ["/search/beach", "/search"],
  ])("sends %s back to %s, a page that exists", (path, parent) => {
    expect(parentOf(path)).toBe(parent);
  });
});

describe("isDetailPath", () => {
  it("leaves the chevron off a job, whose page has its own Back link", () => {
    expect(isDetailPath("/jobs/12")).toBe(false);
    expect(isDetailPath("/sharing/withme/people/3")).toBe(true);
  });
});
