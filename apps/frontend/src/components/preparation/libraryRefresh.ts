import type { LibraryPreparation } from "@librephotos/api-client";

type Scan = LibraryPreparation["scan"];
type RefreshMark = Readonly<{ finished: string | null; shown: number }>;

const FIRST_STEP = 20;
const GROWTH = 1.5;

export function firstMark(scan: Scan, libraryEmpty: boolean): RefreshMark {
  return libraryEmpty ? { finished: null, shown: 0 } : { finished: scan.last_finished_job, shown: scan.current };
}

function nextCount(shown: number): number {
  return shown === 0 ? 1 : Math.max(shown + FIRST_STEP, Math.ceil(shown * GROWTH));
}

export function nextRefresh(mark: RefreshMark, scan: Scan): { mark: RefreshMark; refresh: boolean } {
  if (scan.last_finished_job !== mark.finished) {
    return { mark: { finished: scan.last_finished_job, shown: 0 }, refresh: true };
  }
  if (scan.state === "running" && scan.current >= nextCount(mark.shown)) {
    return { mark: { ...mark, shown: scan.current }, refresh: true };
  }
  return { mark, refresh: false };
}
