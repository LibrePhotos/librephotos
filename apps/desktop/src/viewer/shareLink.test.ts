import { describe, expect, it } from "vitest";
import { expiryCaption, expiryIn, isExpired, shareReach, shareUrl } from "./shareLink";

describe("shareReach", () => {
  it.each([
    ["http://127.0.0.1:8000/public/p/a", "computer"],
    ["http://localhost:3000/public/p/a", "computer"],
    ["http://[::1]:3000/p", "computer"],
    ["http://192.168.1.5/public/p/a", "home"],
    ["http://photos.local/public/p/a", "home"],
    ["http://nas/public/p/a", "home"],
    ["https://photos.example.com/public/p/a", "anywhere"],
    ["not a url", "anywhere"],
  ])("%s works %s", (link, reach) => {
    expect(shareReach(link)).toBe(reach);
  });
});

describe("shareUrl", () => {
  it("puts the server's address in front of the link's path", () => {
    expect(shareUrl("http://h:8000/", "/public/p/abc")).toBe("http://h:8000/public/p/abc");
    expect(shareUrl("http://h:8000", "public/p/abc")).toBe("http://h:8000/public/p/abc");
    expect(shareUrl("http://h:8000", "https://x/public/p/abc")).toBe("https://x/public/p/abc");
  });
});

describe("expiry", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");

  it("says when a link ends", () => {
    expect(expiryCaption("", now)).toBe("Never expires");
    expect(expiryCaption(expiryIn(7, now), now)).toMatch(/^Expires /);
    expect(expiryCaption("2026-12-01T00:00:00Z", now)).toMatch(/^Expired /);
  });

  it("knows an expired link", () => {
    expect(isExpired(null, now)).toBe(false);
    expect(isExpired("2026-12-01T00:00:00Z", now)).toBe(true);
    expect(isExpired(expiryIn(1, now), now)).toBe(false);
  });
});
