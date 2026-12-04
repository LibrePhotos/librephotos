import { describe, expect, it } from "vitest";
import { splitName } from "./setupName";
import { isLoopbackName } from "./useInstallation";

describe("splitName", () => {
  it.each([
    ["Heinz", "Heinz", ""],
    ["  Heinz   Müller ", "Heinz", "Müller"],
    ["Anna Lena Schmidt", "Anna Lena", "Schmidt"],
  ])("%s", (typed, first, last) => {
    expect(splitName(typed)).toEqual({ first_name: first, last_name: last });
  });
});

describe("isLoopbackName", () => {
  it.each([
    ["localhost", true],
    ["photos.localhost", true],
    ["127.0.0.1", true],
    ["127.0.0.2", true],
    ["[::1]", true],
    ["192.168.1.20", false],
    ["127.0.0.1.example.com", false],
    ["localhost.example.com", false],
  ])("%s", (hostname, expected) => {
    expect(isLoopbackName(hostname)).toBe(expected);
  });
});
