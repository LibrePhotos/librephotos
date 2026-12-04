import type { LibraryPreparation } from "@librephotos/api-client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { searchPreparation } from "./searchPreparation";
import { firstScanText, timelinePreparation } from "./timelinePreparation";

const READY: LibraryPreparation = {
  scan: { state: "idle", current: 0, target: 0, last_finished_job: null },
  folder_problem: null,
  recognition: { state: "ready", current: 0, target: 0 },
  download: null,
};
const DOWNLOAD = { received_bytes: 120_000_000, total_bytes: 990_000_000 };
const WAITING = { ...READY.scan, state: "waiting" as const };
const READING = { ...READY.scan, state: "running" as const, current: 120, target: 3000 };
const RECOGNISING = { state: "running" as const, current: 40, target: 3000 };

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

describe("the timeline with its first photos", () => {
  it("counts the ones still to come during the first scan only", () => {
    expect(firstScanText({ ...READY, scan: READING }, i18n.t)).toBe(
      "120 of 3,000 photos are read. The others appear here by themselves."
    );
    expect(firstScanText({ ...READY, scan: { ...READING, last_finished_job: "a" } }, i18n.t)).toBeNull();
    expect(firstScanText({ ...READY, scan: { ...READING, current: 3000 } }, i18n.t)).toBeNull();
    expect(firstScanText(READY, i18n.t)).toBeNull();
  });
});

describe("the empty timeline", () => {
  const scanAgain = vi.fn<() => void>();
  const text = (preparation: Partial<LibraryPreparation>, isRefreshing = false) =>
    timelinePreparation(
      {
        preparation: { ...READY, ...preparation },
        folder: "E:\\Fotos",
        isRefreshing,
        isStarting: false,
        scanAgain,
        locale: "en",
      },
      i18n.t
    );

  it("says nothing of its own when nothing is being prepared", () => {
    expect(text({})).toBeUndefined();
    expect(text({ recognition: { ...READY.recognition, state: "models_missing" } })).toBeUndefined();
  });

  it("counts the download a waiting scan stands behind", () => {
    const state = text({ scan: WAITING, download: DOWNLOAD });
    expect(state?.title).toBe("Getting your photos ready");
    expect(state?.progress?.label).toBe("120 MB of 990 MB downloaded");
    expect(state?.description).toContain("only once");
  });

  it("says the scan is about to start", () => {
    expect(text({ scan: WAITING })?.description).toBe("LibrePhotos starts reading your photos in a moment.");
  });

  it("looks for photos until it knows how many there are", () => {
    expect(text({ scan: { ...READING, current: 0, target: 0 } })?.title).toBe("Looking for your photos");
  });

  it("shows the download a running scan stands behind before its first photo", () => {
    expect(text({ scan: { ...READING, current: 0 }, download: DOWNLOAD })?.progress?.label).toBe(
      "120 MB of 990 MB downloaded"
    );
    expect(text({ scan: { ...READING, current: 0 } })?.progress?.label).toBe("0 of 3,000 photos read");
  });

  it("counts the photos, whether or not the download still runs", () => {
    expect(text({ scan: READING, download: DOWNLOAD })?.progress).toEqual({
      current: 120,
      target: 3000,
      label: "120 of 3,000 photos read",
    });
  });

  it("does not say there are none while the list is being read again", () => {
    const scan = { ...READY.scan, last_finished_job: "a" };
    expect(text({ scan }, true)?.title).toBe("Looking for your photos");
    expect(text({ scan }, false)).toBeUndefined();
  });

  it.each([
    ["drive_not_connected", "The drive with your photos is not connected", "Plug it in"],
    ["folder_blocked_by_macos", "Your photo folder cannot be opened", "Files and Folders"],
    ["folder_unreadable", "Your photo folder cannot be opened", "Check its permissions."],
    ["not_a_folder", "Your photo folder was not found", "This is a file, not a folder."],
  ] as const)("says why the folder cannot be read: %s", (folder_problem, title, reason) => {
    const state = text({ folder_problem });
    expect(state?.title).toBe(title);
    expect(state?.description).toContain(reason);
    expect(state?.description).toContain("Your photo folder is E:\\Fotos.");
    expect(state?.actionLabel).toBe("Try again");
  });

  it("names the folder that is gone and tries again", () => {
    const state = text({
      folder_problem: "folder_missing",
      scan: { ...READY.scan, state: "failed", last_finished_job: "a" },
    });
    expect(state?.description).toContain("E:\\Fotos");
    state?.onAction?.();
    expect(scanAgain).toHaveBeenCalledTimes(1);
  });

  it("offers to try a failed scan again", () => {
    const state = text({ scan: { ...READY.scan, state: "failed", last_finished_job: "a" } });
    expect(state?.title).toBe("Your photos could not be read");
    expect(state?.actionLabel).toBe("Try again");
  });
});

describe("a search", () => {
  const text = (preparation: Partial<LibraryPreparation>) =>
    searchPreparation({ ...READY, ...preparation }, "en", i18n.t);

  it("is complete when nothing is being prepared", () => {
    expect(text({})).toBeUndefined();
    expect(text({ recognition: { state: "running", current: 5, target: 5 } })).toBeUndefined();
    expect(text({ scan: { ...READING, target: 0, current: 0, last_finished_job: "a" } })).toBeUndefined();
  });

  it("says how many photos are read", () => {
    expect(text({ scan: READING, recognition: RECOGNISING })?.description).toContain("120 of 3,000 photos are read");
  });

  it("is complete while a later scan reads the folder again", () => {
    const last_finished_job = "a";
    expect(text({ scan: { ...READING, last_finished_job } })).toBeUndefined();
    expect(text({ scan: { ...WAITING, last_finished_job } })).toBeUndefined();
  });

  it("shows the download the first scan stands behind before its first photo", () => {
    const state = text({ scan: { ...READING, current: 0 }, download: DOWNLOAD });
    expect(state?.description).toContain("120 MB of 990 MB downloaded");
  });

  it("says how many photos are recognised", () => {
    expect(text({ recognition: RECOGNISING })?.description).toContain("40 of 3,000 photos");
  });

  it("says how far the download is", () => {
    const state = text({ recognition: { ...READY.recognition, state: "waiting" }, download: DOWNLOAD });
    expect(state?.description).toContain("120 MB of 990 MB downloaded");
    expect(state?.actionLabel).toBeUndefined();
  });

  it("does not wait for a download search does not need", () => {
    expect(text({ download: DOWNLOAD })).toBeUndefined();
  });

  it("covers the first scan before its first photo", () => {
    expect(text({ scan: WAITING })?.title).toBe("Your photos are still being prepared");
    expect(text({ scan: { ...READING, target: 0, current: 0 } })?.title).toBe("Your photos are still being prepared");
  });

  it("offers to try a failed download again", () => {
    const state = text({ recognition: { ...READY.recognition, state: "download_failed" } });
    expect(state?.actionLabel).toBe("Try again");
    expect(state?.description).toContain("did not work");
  });

  it("offers a download that was never tried without calling it failed", () => {
    const state = text({ recognition: { ...READY.recognition, state: "models_missing" } });
    expect(state?.actionLabel).toBe("Download now");
    expect(state?.description).not.toContain("did not work");
  });
});
