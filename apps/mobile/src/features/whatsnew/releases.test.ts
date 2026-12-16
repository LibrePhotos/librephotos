import { User } from "@librephotos/api-client";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";
import { parseReleases, promptMayShow, releasesForMenu, selectUnseen, WHATS_NEW_RELEASES, type WhatsNewRelease } from "./releases";

function release(version: string, date: string, audience: "all" | "admin" = "all"): WhatsNewRelease {
  return {
    release: version,
    versions: [version],
    date,
    title: `LibrePhotos ${version}`,
    summary: "",
    url: `https://docs.librephotos.com/blog/${version}`,
    highlights: [{ id: `${version}-h`, audience, title: "New", body: "Body", learn_more: "https://docs.librephotos.com" }],
    after_update: [],
  };
}

const RELEASES = [
  release("1.3.0", "2026-03-01T00:00:00Z"),
  release("1.2.0", "2026-02-01T00:00:00Z", "admin"),
  release("1.1.0", "2026-01-01T00:00:00Z"),
];

const viewer = { runningTag: "1.3.0", lastSeenRelease: "1.1.0", dateJoined: "2025-01-01T00:00:00Z", isAdmin: false };

describe("selectUnseen", () => {
  it("shows the releases since the one last seen, leaving out admin-only ones", () => {
    const decision = selectUnseen(RELEASES, viewer);
    expect(decision).toEqual({ kind: "show", tag: "1.3.0", releases: [RELEASES[0]] });
  });

  it("shows admin highlights to an admin", () => {
    const decision = selectUnseen(RELEASES, { ...viewer, isAdmin: true });
    expect(decision.kind === "show" && decision.releases.map((r) => r.release)).toEqual(["1.3.0", "1.2.0"]);
  });

  it("only marks the release seen when nothing in it is for this user", () => {
    expect(selectUnseen(RELEASES, { ...viewer, runningTag: "1.2.0" })).toEqual({ kind: "markSeen", tag: "1.2.0" });
  });

  it("shows nothing for an unknown build or a release already seen", () => {
    expect(selectUnseen(RELEASES, { ...viewer, runningTag: "dev" })).toEqual({ kind: "nothing" });
    expect(selectUnseen(RELEASES, { ...viewer, lastSeenRelease: "1.3.0" })).toEqual({ kind: "nothing" });
  });

  it("marks the running release seen for someone who joined after it", () => {
    expect(selectUnseen(RELEASES, { ...viewer, lastSeenRelease: "", dateJoined: "2026-04-01T00:00:00Z" })).toEqual({
      kind: "markSeen",
      tag: "1.3.0",
    });
  });

  it("lists the running release and the ones before it for the account screen", () => {
    expect(releasesForMenu(RELEASES, "1.2.0", false).map((r) => r.release)).toEqual(["1.1.0"]);
    expect(releasesForMenu(RELEASES, "", true).map((r) => r.release)).toEqual(["1.3.0", "1.2.0", "1.1.0"]);
  });
});

describe("promptMayShow", () => {
  const user = User.parse(SELF_USER);
  it("needs the switch on, a remembered release and a real build", () => {
    const me = { ...user, show_whats_new: true, last_seen_release: "1.1.0" };
    expect(promptMayShow(me, "1.3.0", true)).toBe(true);
    expect(promptMayShow(me, "1.3.0", false)).toBe(false);
    expect(promptMayShow(me, "dev", true)).toBe(false);
    expect(promptMayShow({ ...me, show_whats_new: false }, "1.3.0", true)).toBe(false);
    expect(promptMayShow({ ...me, last_seen_release: undefined }, "1.3.0", true)).toBe(false);
  });
});

it("bundles the web app's release list", () => {
  expect(WHATS_NEW_RELEASES.length).toBeGreaterThan(0);
});

it("falls back to no releases when the release list changes shape", () => {
  expect(parseReleases({ releases: [{ release: "2026w50" }] })).toEqual([]);
  expect(parseReleases(null)).toEqual([]);
  expect(parseReleases({ releases: [release("2026w50", "2026-12-10")] })).toHaveLength(1);
});
