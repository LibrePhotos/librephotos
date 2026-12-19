import { describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { getNavigationItems, isNavItemActive } from "./navigation";

// Only the links are checked here; the labels come from whatever i18n returns.
const t = i18n.getFixedT("en");
const EVERYTHING = { isAuthenticated: true, showsSharing: true };
function item(link: string) {
  const entry = getNavigationItems(t, EVERYTHING).find(candidate => candidate.link === link);
  if (!entry) {
    throw new Error(`no nav item for ${link}`);
  }
  return entry;
}

describe("isNavItemActive", () => {
  it("keeps the timeline entry to its own views, not every path under /", () => {
    const photos = item("/");
    expect(isNavItemActive(photos, "/")).toBe(true);
    expect(isNavItemActive(photos, "/favorites")).toBe(true);
    expect(isNavItemActive(photos, "/videos")).toBe(true);
    expect(isNavItemActive(photos, "/screenshots")).toBe(true);
    expect(isNavItemActive(photos, "/documents")).toBe(true);
    expect(isNavItemActive(photos, "/noalbum")).toBe(true);
    expect(isNavItemActive(photos, "/album")).toBe(false);
    expect(isNavItemActive(photos, "/deleted")).toBe(false);
  });

  it("highlights a section on its sub-pages", () => {
    expect(isNavItemActive(item("/album"), "/album")).toBe(true);
    expect(isNavItemActive(item("/album"), "/album/user/3")).toBe(true);
    expect(isNavItemActive(item("/sharing"), "/sharing/byme/photos")).toBe(true);
    // The face dashboard belongs to People, under Albums
    expect(isNavItemActive(item("/album"), "/faces")).toBe(true);
  });

  it("matches whole path segments only", () => {
    expect(isNavItemActive({ link: "/album" }, "/albums")).toBe(false);
    expect(isNavItemActive(item("/deleted"), "/deletedfoo")).toBe(false);
  });

  it("keeps Photos active on the pages its dropdown opens", () => {
    const photos = item("/");
    expect(isNavItemActive(photos, "/memories")).toBe(true);
    expect(isNavItemActive(photos, "/organizing/duplicates")).toBe(true);
    expect(isNavItemActive(photos, "/organizing/stacks")).toBe(true);
  });

  it("leaves Sharing out where it leads nowhere", () => {
    const sharing = (showsSharing: boolean) =>
      getNavigationItems(t, { isAuthenticated: true, showsSharing }).find(entry => entry.link === "/sharing")?.display;
    expect(sharing(true)).toBe(true);
    expect(sharing(false)).toBe(false);
  });

  it("leaves Memories and Organizing out of the menu", () => {
    const links = getNavigationItems(t, EVERYTHING).map(entry => entry.link);
    expect(links).not.toContain("/memories");
    expect(links.some(link => link.startsWith("/organizing"))).toBe(false);
  });
});
