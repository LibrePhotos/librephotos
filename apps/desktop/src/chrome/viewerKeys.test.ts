import { describe, expect, it } from "vitest";
import { shortcutSections, viewerCommand, type KeyContext, type KeyPress } from "./viewerKeys";

const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  repeat: false,
  onVideo: false,
  ...extra,
});

const photo: KeyContext = { slideshow: false, video: false, fullscreen: false, dialogOpen: false };
const video: KeyContext = { ...photo, video: true };
const slideshow: KeyContext = { ...photo, slideshow: true, fullscreen: true };

describe("viewerCommand", () => {
  it("leaves every key to a dialog that is open over the viewer", () => {
    const dialog: KeyContext = { ...photo, dialogOpen: true };
    for (const key of ["ArrowLeft", "ArrowRight", "Delete", "Escape", "d", "i", "?"]) {
      expect(viewerCommand(press(key), dialog)).toBeNull();
    }
    expect(viewerCommand(press("ArrowRight"), photo)).toEqual({ type: "next" });
  });

  it("acts once on a held key except for stepping and zooming", () => {
    for (const key of ["d", "Delete", "g", "s", "F11", "?", " "]) {
      expect(viewerCommand(press(key, { repeat: true }), photo)).toBeNull();
    }
    expect(viewerCommand(press("s", { repeat: true }), slideshow)).toBeNull();
    expect(viewerCommand(press("ArrowRight", { repeat: true }), photo)).toEqual({ type: "next" });
    expect(viewerCommand(press("ArrowLeft", { repeat: true }), slideshow)).toEqual({ type: "prev" });
    expect(viewerCommand(press("+", { repeat: true }), photo)).toEqual({ type: "zoomIn" });
  });

  it("adds the web's letters next to the desktop's keys", () => {
    expect(viewerCommand(press("s"), photo)).toEqual({ type: "slideshow" });
    expect(viewerCommand(press("F5"), photo)).toEqual({ type: "slideshow" });
    expect(viewerCommand(press("g"), photo)).toEqual({ type: "fullscreen" });
    expect(viewerCommand(press("F11"), photo)).toEqual({ type: "fullscreen" });
    expect(viewerCommand(press("d"), photo)).toEqual({ type: "delete", skipConfirm: false });
    expect(viewerCommand(press("Delete", { shiftKey: true }), photo)).toEqual({ type: "delete", skipConfirm: true });
    expect(viewerCommand(press("i"), photo)).toEqual({ type: "info" });
    expect(viewerCommand(press("z"), photo)).toEqual({ type: "toggleZoom" });
    expect(viewerCommand(press("t"), photo)).toEqual({ type: "liveText" });
  });

  it("keeps 0 and 1 for fit and 100 % and rates with Ctrl or Cmd", () => {
    expect(viewerCommand(press("0"), photo)).toEqual({ type: "fit" });
    expect(viewerCommand(press("1"), photo)).toEqual({ type: "actualSize" });
    expect(viewerCommand(press("4", { ctrlKey: true }), photo)).toEqual({ type: "rate", stars: 4 });
    expect(viewerCommand(press("0", { metaKey: true }), photo)).toEqual({ type: "rate", stars: 0 });
    expect(viewerCommand(press("3"), photo)).toBeNull();
  });

  it("plays or pauses a shown video with Space and starts a slideshow on a photo", () => {
    expect(viewerCommand(press(" "), video)).toEqual({ type: "playPauseVideo" });
    expect(viewerCommand(press(" "), photo)).toEqual({ type: "slideshow" });
    expect(viewerCommand(press(" ", { onVideo: true }), video)).toBeNull();
  });

  it("leaves fullscreen with Escape, otherwise fits the picture", () => {
    expect(viewerCommand(press("Escape"), { ...photo, fullscreen: true })).toEqual({ type: "exitFullscreen" });
    expect(viewerCommand(press("Escape"), photo)).toEqual({ type: "fit" });
  });

  it("copies and opens only with Ctrl or Cmd", () => {
    expect(viewerCommand(press("c", { ctrlKey: true }), photo)).toEqual({ type: "copy" });
    expect(viewerCommand(press("c"), photo)).toBeNull();
    expect(viewerCommand(press("o", { metaKey: true }), photo)).toEqual({ type: "open" });
    expect(viewerCommand(press("f", { ctrlKey: true }), photo)).toBeNull();
  });

  it("pauses, steps and stops a slideshow, and any other key stops it", () => {
    expect(viewerCommand(press(" "), slideshow)).toEqual({ type: "pauseSlideshow" });
    expect(viewerCommand(press("ArrowRight"), slideshow)).toEqual({ type: "next" });
    expect(viewerCommand(press("ArrowLeft"), slideshow)).toEqual({ type: "prev" });
    expect(viewerCommand(press("g"), slideshow)).toEqual({ type: "fullscreen" });
    expect(viewerCommand(press("s"), slideshow)).toEqual({ type: "stopSlideshow" });
    expect(viewerCommand(press("Escape"), slideshow)).toEqual({ type: "stopSlideshow" });
    expect(viewerCommand(press("x"), slideshow)).toEqual({ type: "stopSlideshow" });
    expect(viewerCommand(press("Shift"), slideshow)).toBeNull();
  });

  it("opens the shortcut list with ? everywhere", () => {
    expect(viewerCommand(press("?", { shiftKey: true }), photo)).toEqual({ type: "shortcuts" });
    expect(viewerCommand(press("?", { shiftKey: true }), slideshow)).toEqual({ type: "shortcuts" });
  });
});

describe("shortcutSections", () => {
  it("lists the viewer, slideshow and library keys with the platform's modifier", () => {
    const sections = shortcutSections("⌘");
    expect(sections.map(s => s.title)).toEqual(["Viewer", "Actions", "Slideshow", "Library", "Everywhere"]);
    const copy = sections[1]?.rows.find(r => r.label === "Copy to clipboard");
    expect(copy?.keys).toEqual([["⌘", "C"]]);
  });
});
