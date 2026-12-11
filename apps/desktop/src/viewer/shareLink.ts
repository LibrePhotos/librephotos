export type ShareReach = "computer" | "home" | "anywhere";

const HOME_NAME_ENDINGS = [".local", ".lan", ".internal", ".home.arpa", ".fritz.box"];

function ipv4Reach(host: string): ShareReach | null {
  if (!/^\d+(\.\d+){3}$/.test(host)) return null;
  const [first, second] = host.split(".").map(Number);
  if (first === undefined || second === undefined) return null;
  if (first === 127 || first === 0) return "computer";
  const isPrivate =
    first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168) || (first === 169 && second === 254);
  return isPrivate ? "home" : "anywhere";
}

function ipv6Reach(host: string): ShareReach | null {
  if (!host.startsWith("[")) return null;
  if (host === "[::1]" || host === "[::]") return "computer";
  return /^\[(f[cd]|fe[89ab])/.test(host) ? "home" : "anywhere";
}

function nameReach(host: string): ShareReach {
  if (host === "localhost" || host.endsWith(".localhost")) return "computer";
  const isHomeName = !host.includes(".") || HOME_NAME_ENDINGS.some(ending => host.endsWith(ending));
  return isHomeName ? "home" : "anywhere";
}

export function shareReach(link: string): ShareReach {
  if (!URL.canParse(link)) return "anywhere";
  const host = new URL(link).hostname.toLowerCase().replace(/\.$/, "");
  return ipv4Reach(host) ?? ipv6Reach(host) ?? nameReach(host);
}

export const REACH_NOTE: Record<Exclude<ShareReach, "anywhere">, string> = {
  computer: "Only this computer can open this link. To give someone the photo, download it and send it, for example by email.",
  home: "This link only works in your home network. To give the photo to anyone else, download it and send it, for example by email.",
};

export function shareUrl(server: string, path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${server.replace(/\/+$/, "")}${path.startsWith("/") ? "" : "/"}${path}`;
}

export function expiryIn(days: number, now: number = Date.now()): string {
  return new Date(now + days * 86_400_000).toISOString();
}

export function isExpired(expiresAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!expiresAt) return false;
  const at = Date.parse(expiresAt);
  return Number.isFinite(at) && at < now;
}

function relative(at: number, now: number): string {
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const diff = at - now;
  const days = Math.round(diff / 86_400_000);
  if (Math.abs(days) >= 1) return format.format(days, "day");
  const hours = Math.round(diff / 3_600_000);
  if (Math.abs(hours) >= 1) return format.format(hours, "hour");
  return format.format(Math.round(diff / 60_000), "minute");
}

export function expiryCaption(expiresAt: string | null | undefined, now: number = Date.now()): string {
  if (!expiresAt) return "Never expires";
  const at = Date.parse(expiresAt);
  if (!Number.isFinite(at)) return "Never expires";
  return at < now ? `Expired ${relative(at, now)}` : `Expires ${relative(at, now)}`;
}
