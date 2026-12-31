/**
 * Toasts are built from translation strings with placeholders. A call that
 * passes other names than the string uses shows the raw placeholder: every
 * album rename said "{{albumTitle}} was successfully renamed to {{newAlbumTitle}}".
 */
import { MantineProvider } from "@mantine/core";
import { act, createElement } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { notification } from ".";
import i18n from "../../i18n";
import { toast } from "./toast";

type Shown = {
  title?: string;
  message?: ReactNode;
  color?: string;
  icon?: ReactNode;
  className?: string;
  id?: string;
  autoClose?: number | false;
  onClose?: () => void;
};

const { showNotification, hideNotification, updateNotification } = vi.hoisted(() => ({
  showNotification: vi.fn<(notification: Shown) => void>(),
  hideNotification: vi.fn<(id: string) => void>(),
  updateNotification: vi.fn<(notification: Shown) => void>(),
}));
vi.mock("@mantine/notifications", () => ({ showNotification, hideNotification, updateNotification }));

const lastShown = (): Shown => {
  const shown = showNotification.mock.calls.at(-1)?.[0];
  if (!shown) throw new Error("no notification was shown");
  return shown;
};

beforeAll(async () => {
  // jsdom has no matchMedia, MantineProvider needs it
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
});

/** What a toast's message says; one with an Undo button is a component (#127). */
const textOf = (message: ReactNode): string =>
  renderToStaticMarkup(createElement(MantineProvider, { env: "test" }, message));

beforeEach(() => {
  showNotification.mockReset();
  hideNotification.mockReset();
  updateNotification.mockReset();
});

// The mock never closes a toast: close each one, so a counted toast does not carry into the next test
afterEach(() => {
  showNotification.mock.calls.forEach(([shown]) => shown.onClose?.());
});

describe("notifications", () => {
  // The primitives take any message, so they are tested on their own below.
  const helpers = Object.entries(notification).filter(([name]) => !(name in toast));

  it.each(helpers)("%s fills in every placeholder", (_name, show) => {
    // An array stands in for both a name and a list of names (taggedPhotos). The arguments
    // fit no notifier's parameters on purpose, so the call is made through Reflect.apply.
    Reflect.apply(show, undefined, [["A"], 2, true]);

    const { title, message } = lastShown();
    expect(`${title ?? ""} ${textOf(message)}`).not.toContain("{{");
  });

  it("names the old and the new title of a renamed album", () => {
    notification.renameAlbum("Summer", "Summer 2026");

    expect(lastShown().message).toBe("Summer was successfully renamed to Summer 2026.");
  });

  it("says what went wrong with a refused login, not the field name", () => {
    notification.authError(true, "detail", "No active account found with the given credentials");

    expect(lastShown()).toMatchObject({ title: "Login failed", message: "Incorrect username or password." });
  });

  it("keeps the server's text for other authentication errors", () => {
    notification.authError(false, "detail", "Token is invalid or expired");

    expect(lastShown()).toMatchObject({ title: "Detail", message: "Token is invalid or expired" });
  });

  describe("server errors", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    afterEach(() => logged.mockClear());

    it("name the action that failed, and keep the endpoint and GitHub out of the toast", () => {
      notification.serverError("/photosedit/favorite/", "POST");

      expect(lastShown()).toMatchObject({
        color: "red",
        title: "Couldn't update favorites",
        message: "The server could not finish this. Try again in a moment.",
      });
      expect(logged).toHaveBeenCalledWith(expect.stringContaining("/photosedit/favorite/"));
    });

    it("say something went wrong where the endpoint names no action", () => {
      notification.serverError("/photos/?page=2", "GET");

      expect(lastShown().title).toBe("Something went wrong");
      expect(String(lastShown().message)).not.toMatch(/photos\/|GitHub/);
    });

    it("stay quiet about a list that says itself what went wrong, but not about a change to it", () => {
      const before = showNotification.mock.calls.length;
      notification.serverError("/faces/name-suggestions/?min_confidence=0.7", "GET");
      notification.serverError("/name-shares/", "GET");
      expect(showNotification.mock.calls.length).toBe(before);
      expect(logged).toHaveBeenCalledTimes(2);

      notification.serverError("/name-shares/", "POST");
      expect(showNotification.mock.calls.length).toBe(before + 1);
    });

    it("log a response that did not match its schema, and toast it once in plain words", () => {
      notification.parseError("search photos: expected string");

      expect(lastShown()).toMatchObject({ title: "Couldn't read the server's answer", id: "parse-error" });
      expect(String(lastShown().message)).not.toMatch(/expected string|GitHub/);
      expect(logged).toHaveBeenCalledWith(expect.stringContaining("expected string"));
    });
  });
});

describe("routine photo changes", () => {
  it("say what happened in one sentence, with no title and real plurals", () => {
    notification.togglePhotosFavorite(2, true);
    expect(lastShown()).toMatchObject({ message: "Added 2 photos to favorites", title: undefined, color: "green" });

    notification.togglePhotosHidden(1, true);
    expect(lastShown()).toMatchObject({ message: "Hid 1 photo", title: undefined });

    notification.togglePhotoDelete(true, 3);
    expect(lastShown()).toMatchObject({ message: "Moved 3 photos to the trash", title: undefined });

    notification.addPhotosToAlbum("Lisbon", 1);
    expect(lastShown()).toMatchObject({ message: "Added 1 photo to Lisbon", title: undefined });
  });

  it("add up while on screen, and offer the Undo of each change (#127)", () => {
    notification.togglePhotosArchived(1, true, () => Promise.resolve());
    notification.togglePhotosArchived(2, true, () => Promise.resolve());

    const latest = updateNotification.mock.calls.at(-1)?.[0];
    expect(latest?.autoClose).toBe(8001);
    expect(textOf(latest?.message)).toContain("3 photos archived");
    expect(textOf(latest?.message)).toContain("Undo");
  });
});

describe("merging suggested people", () => {
  it("says how many pairs merged and how many were skipped", () => {
    notification.mergeSuggestedPeople(2, 1, 0);
    expect(lastShown()).toMatchObject({
      message: "2 pairs of people merged. 1 pair was skipped: one of its people was already merged or deleted.",
      color: "green",
    });
  });

  it("warns about the pairs that could not be merged", () => {
    notification.mergeSuggestedPeople(1, 0, 2);
    expect(lastShown()).toMatchObject({
      message: "1 pair of people merged. 2 pairs could not be merged. Try them again.",
      color: "orange",
    });
  });

  it("titles the warning as no merge when every pair failed", () => {
    notification.mergeSuggestedPeople(0, 0, 2);
    expect(lastShown()).toMatchObject({ title: "No people merged", color: "orange" });
  });
});

describe("notification primitives", () => {
  it.each([
    ["success", "green"],
    ["warning", "orange"],
    ["error", "red"],
  ] as const)("%s shows a %s toast", (kind, color) => {
    notification[kind]("Saved");

    expect(lastShown()).toMatchObject({ message: "Saved", color });
  });

  it("passes the title, id and autoClose through", () => {
    notification.success("Moved to Trash", { title: "Photos", id: "photo-undo", autoClose: 10000 });

    expect(lastShown()).toMatchObject({ title: "Photos", id: "photo-undo", autoClose: 10000 });
  });

  it("keeps a toast open when autoClose is false", () => {
    notification.error("Upload failed", { autoClose: false });

    expect(lastShown().autoClose).toBe(false);
  });

  it("leaves the title, id and autoClose out when they are not given", () => {
    notification.warning("Heads up");

    expect(lastShown()).toMatchObject({ message: "Heads up", color: "orange" });
    expect(lastShown()).not.toHaveProperty("title", expect.anything());
    expect(lastShown()).not.toHaveProperty("id", expect.anything());
    expect(lastShown()).not.toHaveProperty("autoClose", expect.anything());
  });

  it.each([
    ["success", "tabler-icon-check"],
    ["warning", "tabler-icon-alert-triangle"],
    ["error", "tabler-icon-alert-circle"],
  ] as const)("gives a %s toast its status icon and accent", (kind, icon) => {
    notification[kind]("Saved");

    expect(textOf(lastShown().icon)).toContain(icon);
    expect(lastShown().className).toEqual(expect.any(String));
  });

  it("hides the toast with the given id", () => {
    notification.hide("photo-undo");

    expect(hideNotification).toHaveBeenCalledWith("photo-undo");
    expect(showNotification).not.toHaveBeenCalled();
  });
});

describe("counted toasts (#599: faces confirmed one at a time)", () => {
  it("raise the number on the toast on screen instead of stacking another", () => {
    notification.addFacesToPerson("Anna", 1);
    notification.addFacesToPerson("Anna", 2);

    expect(showNotification).toHaveBeenCalledTimes(1);
    expect(updateNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "faces-labeled-Anna", message: "3 faces named Anna" })
    );
  });

  it("add up the matching faces labelled along in a burst beside the faces (#2754)", () => {
    notification.addFacesToPerson("Dora", 1, undefined, 1);
    expect(lastShown().message).toBe("1 face named Dora. The same face on 1 almost identical photo has the name too");

    notification.addFacesToPerson("Dora", 1, undefined, 3);
    expect(updateNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({
        message: "2 faces named Dora. The same face on 4 almost identical photos has the name too",
      })
    );
  });

  it("count each person on their own toast", () => {
    notification.addFacesToPerson("Ben", 1);
    notification.addFacesToPerson("Cleo", 1);

    expect(showNotification).toHaveBeenCalledTimes(2);
    expect(updateNotification).not.toHaveBeenCalled();
  });

  it("start again from the new count once the toast has closed", () => {
    notification.deleteFaces(2);
    lastShown().onClose?.();
    notification.deleteFaces(1);

    expect(showNotification).toHaveBeenCalledTimes(2);
    expect(lastShown()).toMatchObject({ id: "faces-deleted", message: "Deleted 1 face", color: "green" });
  });
});

describe("date rules applied (#437)", () => {
  it("says how many photos moved and how many keep the date set by hand", () => {
    notification.dateRulesApplied(312, 41, 0);

    expect(lastShown()).toMatchObject({
      title: "Date rules applied",
      message: "312 photos moved to another day. 41 photos keep the date you set by hand.",
      color: "green",
    });
  });

  it("leaves out the hand-set count when there is none", () => {
    notification.dateRulesApplied(1, 0, 0);

    expect(lastShown().message).toBe("1 photo moved to another day.");
  });

  it("stays open as a warning when some dates could not be read", () => {
    notification.dateRulesApplied(0, 0, 2);

    expect(lastShown()).toMatchObject({
      message: "0 photos moved to another day. The dates of 2 photos could not be read; the job list has the details.",
      color: "orange",
      autoClose: false,
    });
  });
});

describe("bulk date change (#2278)", () => {
  it("says how many photos changed and leaves out skips that did not happen", () => {
    notification.photosDateChanged(3, 0, 0);

    expect(lastShown()).toMatchObject({ title: "Date and time changed", message: "3 photos got their new date." });
  });

  it("counts the photos without a date and those already in another zone (#3042)", () => {
    notification.photosDateChanged(1, 2, 1);

    expect(lastShown().message).toBe(
      "1 photo got its new date. 2 photos without a date were skipped. " +
        "1 photo already in another time zone than the From zone was skipped."
    );
  });
});

describe("toasts with an Undo (#127)", () => {
  /** Shows the message as the toast would, and clicks its Undo button. */
  async function clickUndo(message: ReactNode) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(createElement(MantineProvider, { env: "test" }, message)));
    const undo = Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Undo");
    if (!undo) throw new Error("the toast has no Undo button");
    await act(async () => undo.click());
    await act(async () => root.unmount());
    container.remove();
  }

  it("get an Undo button and stay 8 s", () => {
    notification.deleteFaces(2, () => Promise.resolve());

    expect(lastShown().autoClose).toBe(8000);
    expect(textOf(lastShown().message)).toContain("Deleted 2 faces");
    expect(textOf(lastShown().message)).toContain("Undo");
  });

  it("close and undo every action the toast adds up, the latest first", async () => {
    const undone: string[] = [];
    notification.removeFacesFromPerson(1, async () => {
      undone.push("first");
    });
    notification.removeFacesFromPerson(1, async () => {
      undone.push("second");
    });
    const latest = updateNotification.mock.calls.at(-1)?.[0];

    await clickUndo(latest?.message);

    expect(hideNotification).toHaveBeenCalledWith("faces-unlabeled-undo");
    expect(undone).toEqual(["second", "first"]);
  });

  it("say who is no longer suggested after Not this person (#2747)", () => {
    // Without an undo the message is the plain text
    notification.rejectFacesFromPeople(["Anna"], 1);

    expect(lastShown().message).toBe(
      `Anna won't be suggested for this face again. It is under "Not recognised yet" now.`
    );

    notification.rejectFacesFromPeople(["Anna", "Ben"], 1);

    expect(updateNotification.mock.calls.at(-1)?.[0].message).toBe(
      `Anna and Ben won't be suggested for these 2 faces again. They are under "Not recognised yet" now.`
    );
  });

  it("start counting afresh after an Undo", async () => {
    notification.deleteFaces(3, () => Promise.resolve());
    await clickUndo(lastShown().message);
    notification.deleteFaces(1);

    expect(showNotification).toHaveBeenCalledTimes(2);
    expect(lastShown()).toMatchObject({ message: "Deleted 1 face", autoClose: undefined });
  });
});

describe("moving photos (#352)", () => {
  const counts = { moved: 3, skipped: 0, refused: 0, failed: 0 };

  it("names the folder the photos went to", () => {
    notification.photosMoved(counts, "Porto");
    expect(lastShown()).toMatchObject({ color: "green", message: "Moved 3 photos to Porto." });
  });

  it("says how many stayed, and keeps that toast up", () => {
    notification.photosMoved({ ...counts, skipped: 1, failed: 1 }, "Porto");
    expect(lastShown()).toMatchObject({
      color: "orange",
      message: "Moved 3 photos to Porto. 2 photos stayed where they were.",
      autoClose: false,
    });
    notification.photosMoved({ ...counts, moved: 0, refused: 1 }, "Porto");
    expect(lastShown().message).toBe("Nothing moved: 1 photo stayed where it was.");
  });

  it("says which photos move once their file is written", () => {
    notification.photosMoved({ ...counts, busy: 1 }, "Porto");
    expect(lastShown()).toMatchObject({
      color: "green",
      message: "Moved 3 photos to Porto. 1 photo was being written to and moves in a moment.",
    });
    notification.photosMoved({ ...counts, moved: 0, busy: 1 }, "Porto");
    expect(lastShown()).toMatchObject({
      color: "gray",
      message: "1 photo was being written to and moves in a moment.",
    });
    notification.photosRenamed({ renamed: 2, unchanged: 0, undated: 0, refused: 0, failed: 0, busy: 2 });
    expect(lastShown().message).toBe("Renamed 2 photos. 2 photos were being written to and are renamed in a moment.");
  });

  it("shows the server's reason for a refused move, else a plain one", () => {
    notification.photosMoveFailed("The folder is not in your library.");
    expect(lastShown()).toMatchObject({ color: "red", message: "The folder is not in your library." });
    notification.photosMoveFailed(null);
    expect(lastShown().message).toBe("The photos could not be moved.");
    notification.movePhotosStarted();
    expect(lastShown().message).toBe("The photos are moving in the background.");
  });
});

describe("sorting and renaming photos by date (#2773, #2774)", () => {
  const counts = { renamed: 3, unchanged: 0, undated: 0, refused: 0, failed: 0 };

  it("counts undated photos of a sort as staying", () => {
    notification.photosMoved({ moved: 2, skipped: 0, refused: 0, failed: 0, undated: 1 }, "sorted");
    expect(lastShown().message).toBe("Moved 2 photos to sorted. 1 photo stayed where it was.");
  });

  it("says how many were renamed and how many kept their names", () => {
    notification.photosRenamed(counts);
    expect(lastShown()).toMatchObject({ color: "green", message: "Renamed 3 photos." });
    notification.photosRenamed({ ...counts, undated: 2, unchanged: 1 });
    expect(lastShown().message).toBe("Renamed 3 photos. 3 photos kept their names.");
  });

  it("keeps a toast with failed photos up and says their files kept the old names", () => {
    notification.photosRenamed({ ...counts, failed: 1 });
    expect(lastShown()).toMatchObject({
      color: "orange",
      message: "Renamed 3 photos. 1 photo could not be renamed: its files kept their old name.",
      autoClose: false,
    });
  });

  it("shows the server's reason for a refused rename, else a plain one", () => {
    notification.photosRenameFailed("A scan of your library is running.");
    expect(lastShown()).toMatchObject({ color: "red", message: "A scan of your library is running." });
    notification.photosRenameFailed(null);
    expect(lastShown().message).toBe("The photos could not be renamed.");
    notification.renamePhotosStarted();
    expect(lastShown().message).toBe("The photos are being renamed in the background.");
  });
});
