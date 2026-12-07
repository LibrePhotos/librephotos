import { bigThumbnailUrl, squareThumbnailUrl, type AlbumRole, type SimpleUser, type UserAlbum } from "@librephotos/api-client";

export type MemberRole = "none" | AlbumRole;

const DAY_MS = 24 * 60 * 60 * 1000;

export function userDisplayName(user: Pick<SimpleUser, "first_name" | "last_name" | "username">): string {
  return `${user.first_name} ${user.last_name}`.trim() || user.username;
}

export function publicAlbumUrl(base: string, slug: string): string {
  return `${base}/public/s/${slug}`;
}

export function serverLinkUrl(base: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
}

export function stillThumbnailUrl(base: string, imageHash: string, video: boolean | undefined): string {
  return video ? bigThumbnailUrl(base, imageHash) : squareThumbnailUrl(base, imageHash);
}

export function isServerUrl(base: string, url: string): boolean {
  const root = base.replace(/\/+$/, "");
  return root !== "" && (url === root || url.startsWith(`${root}/`));
}

export function ownsAlbum(album: Pick<UserAlbum, "my_role" | "owner">, userId: number | null): boolean {
  if (album.my_role !== undefined) return album.my_role === "owner";
  return userId != null && album.owner.id === userId;
}

export function contributedCount(album: UserAlbum | undefined, userId: number): number {
  const member = album?.members.find((m) => m.user.id === userId);
  return member?.role === "contributor" ? member.photo_count : 0;
}

export type AlbumMemberRow = { user: SimpleUser; role: AlbumRole; photoCount: number };

export function albumMembers(album: UserAlbum | undefined): AlbumMemberRow[] {
  if (!album) return [];
  const rows: AlbumMemberRow[] = album.members.map((m) => ({ user: m.user, role: m.role, photoCount: m.photo_count }));
  for (const user of album.shared_to ?? []) {
    if (!rows.some((row) => row.user.id === user.id)) rows.push({ user, role: "viewer", photoCount: 0 });
  }
  return rows.sort((a, b) => userDisplayName(a.user).localeCompare(userDisplayName(b.user)));
}

export function isLinkExpired(expiresAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!expiresAt) return false;
  const at = Date.parse(expiresAt);
  return Number.isFinite(at) && at < now;
}

export function expiryInDays(days: number, now: number = Date.now()): string {
  return new Date(now + days * DAY_MS).toISOString();
}

export const SLUG_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function normalizeSlug(value: string): string {
  return value.trim();
}
