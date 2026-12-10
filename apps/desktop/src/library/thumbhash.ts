import { thumbHashToDataURL } from "thumbhash";

const MAX_CACHED = 1000;
const cache = new Map<string, string | null>();

function decode(hash: string): string | null {
  try {
    const bytes = Uint8Array.from(atob(hash), char => char.charCodeAt(0));
    return thumbHashToDataURL(bytes);
  } catch {
    return null;
  }
}

export function thumbhashUrl(hash: string | null | undefined): string | null {
  if (!hash) return null;
  const known = cache.get(hash);
  if (known !== undefined) return known;
  const url = decode(hash);
  if (cache.size >= MAX_CACHED) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(hash, url);
  return url;
}
