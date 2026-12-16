import type { LibraryPreparation } from "@librephotos/api-client";
import i18n from "@/i18n";
import { isPreparing, searchPreparation } from "./searchPreparation";

const t = i18n.getFixedT("en");

function preparation(overrides: Partial<LibraryPreparation> = {}): LibraryPreparation {
  return {
    scan: { state: "idle", current: 10, target: 10, last_finished_job: "2026-12-01T00:00:00Z" },
    folder_problem: null,
    recognition: { state: "ready", current: 10, target: 10 },
    download: null,
    ...overrides,
  };
}

describe("searchPreparation", () => {
  it("says nothing once the library is ready", () => {
    expect(searchPreparation(preparation(), t)).toBeUndefined();
    expect(isPreparing(preparation())).toBe(false);
  });

  it("counts the photos read during the first scan", () => {
    const first = preparation({ scan: { state: "running", current: 3, target: 40, last_finished_job: null } });
    expect(searchPreparation(first, t)?.description).toBe("3 of 40 photos are read. Search cannot find all of them yet.");
    expect(isPreparing(first)).toBe(true);
  });

  it("counts the photos recognised so far", () => {
    const running = preparation({ recognition: { state: "running", current: 1, target: 5 } });
    expect(searchPreparation(running, t)).toEqual({
      title: "Your photos are still being prepared",
      description: "LibrePhotos has looked at 1 of 5 photos. Search cannot find all of them yet.",
    });
  });

  it("shows the download progress while models download", () => {
    const waiting = preparation({
      recognition: { state: "waiting", current: 0, target: 5 },
      download: { received_bytes: 1024, total_bytes: 2048 },
    });
    expect(searchPreparation(waiting, t)?.description).toContain("1.02 kB of 2.05 kB");
  });

  it("offers to download missing models or to try a failed download again", () => {
    const missing = preparation({ recognition: { state: "models_missing", current: 0, target: 5 } });
    expect(searchPreparation(missing, t)?.actionLabel).toBe("Download now");
    const failed = preparation({ recognition: { state: "download_failed", current: 0, target: 5 } });
    expect(searchPreparation(failed, t)?.actionLabel).toBe("Try again");
  });
});
