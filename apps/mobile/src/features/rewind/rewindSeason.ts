import type { Rewind, SiteSettings, User } from "@librephotos/api-client";

const REWIND_MIN_ITEMS = 10;

export function rewindSeasonYear(today: Date): number | null {
  const month = today.getMonth() + 1;
  const day = today.getDate();
  if (month === 12 && day >= 20) return today.getFullYear();
  if (month === 1 && day <= 6) return today.getFullYear() - 1;
  return null;
}

export function rewindToOpen(
  user: Pick<User, "rewind_seen_year"> | undefined,
  settings: Pick<SiteSettings, "rewind_enabled"> | undefined,
  today: Date
): number | null {
  const year = rewindSeasonYear(today);
  if (year === null || settings?.rewind_enabled !== true) return null;
  const seen = user?.rewind_seen_year;
  return seen !== undefined && seen < year ? year : null;
}

export function rewindWorthShowing(rewind: Pick<Rewind, "photo_count" | "video_count"> | undefined): boolean {
  return rewind !== undefined && rewind.photo_count + rewind.video_count >= REWIND_MIN_ITEMS;
}

export function rewindStillUnseen(user: Pick<User, "rewind_seen_year"> | undefined, year: number): boolean {
  return user?.rewind_seen_year !== undefined && user.rewind_seen_year < year;
}
