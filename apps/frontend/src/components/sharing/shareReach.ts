export type ShareReach = "computer" | "home" | "anywhere";

const HOME_NAME_ENDINGS = [".local", ".lan", ".internal", ".home.arpa", ".fritz.box"];

function ipv4Reach(host: string): ShareReach | null {
  if (!/^\d+(\.\d+){3}$/.test(host)) return null;
  const [first, second] = host.split(".").map(Number);
  if (first === undefined || second === undefined) return null;
  if (first === 127 || first === 0) return "computer";
  const isPrivate =
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 169 && second === 254);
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
