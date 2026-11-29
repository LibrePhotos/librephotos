import { decodeJwtClaims, decodeJwtExp } from "@librephotos/api-client";
import { fromUnixSeconds } from "../util/dateUtils";
import { isCookiePath, readCookie, removeCookie, writeCookie } from "./documentCookie";

/**
 * The web keeps its JWTs in script-readable cookies, and every one of them
 * lives at the site root.
 *
 * A cookie set without a path is scoped by the browser to the folder of the
 * page that set it. A token refreshed while browsing `/search/...` became a
 * second `access` cookie at `/search`, next to the one login left at `/`; and a
 * cookie removed without a path is removed only from the current folder. So
 * logging out from `/search/...` left the `/` token in place, the next request
 * sent it, and the app was signed straight back in -- until a logout happened
 * to be made from the right page.
 */
const AUTH_COOKIE_PATH = "/";

/**
 * The flags of the `access` and `refresh` cookies, the same as the server
 * gives them (apps/backend/api/accounts/cookies.py): at `/`, `SameSite=Lax`, so
 * they stay off cross-site subrequests and POSTs, and `Secure` on a page
 * served over HTTPS, so they never travel over plain HTTP. Not `Secure` on a
 * plain-HTTP page, where the browser would refuse the cookie.
 *
 * They cannot be `HttpOnly`: the web reads them to send them as bearer tokens.
 */
export function authCookieOptions(protocol: string = window.location.protocol) {
  return { path: AUTH_COOKIE_PATH, sameSite: "lax", secure: protocol === "https:" } as const;
}

/**
 * The server sets `jwt` HttpOnly now and clears it on logout; removing it here
 * still clears a script-readable copy an older version set.
 */
const AUTH_COOKIES = ["access", "refresh", "jwt"] as const;

/**
 * Every folder an earlier version could have left a copy in that this page
 * can see: `/` and each folder above the page, down to its own. On
 * `/librephotos/search/x` that is `/`, `/librephotos` and
 * `/librephotos/search`.
 *
 * The browser scopes a cookie set without a path to the page's folder: the
 * path up to, but not including, its last `/` (or `/` itself when that is the
 * only one). A page sees the cookies of its own folder and of every folder
 * above it, so a copy made on any of those pages -- the login page of a
 * subpath install at `/librephotos`, say -- is one of these.
 *
 * A folder whose name holds a `;` cannot be named in a cookie's `Path` (the `;` would start
 * another attribute), so it is left out rather than failing the logout.
 */
function visibleCookieFolders() {
  const folders: string[] = [AUTH_COOKIE_PATH];
  let folder = "";
  // Drop the leading "" and the page's own name: what is left are the folders.
  for (const segment of window.location.pathname.split("/").slice(1, -1)) {
    folder += `/${segment}`;
    folders.push(folder);
  }
  return folders.filter(isCookiePath);
}

/** A JWT cookie's value, or undefined when it is not set. */
export function getAuthCookie(name: "access" | "refresh"): string | undefined {
  return readCookie(name);
}

export function hasLiveSession(now: number = Date.now()): boolean {
  const refresh = getAuthCookie("refresh");
  if (!refresh) return false;
  const exp = decodeJwtExp(refresh);
  return exp === null || exp * 1000 > now;
}

/**
 * When a "Remember me" sign-in ends: the `remember_until` claim (seconds since
 * the epoch) the backend writes into the refresh token and into every access
 * token minted from it (apps/backend/api/accounts/tokens.py). Undefined for a
 * plain or SSO sign-in, and for a value that is not a JWT.
 */
function rememberedUntil(token: string): Date | undefined {
  const claim = decodeJwtClaims(token)?.remember_until;
  return typeof claim === "number" ? fromUnixSeconds(claim).toJSDate() : undefined;
}

/**
 * Store a token at `/`. A token from a "Remember me" sign-in gets an expiry,
 * so it outlives the browser session and goes when the sign-in ends; any other
 * stays a session cookie, gone when the browser closes. The claim travels in
 * every refreshed access token, so a silent refresh keeps the lifetime with
 * nothing else to remember.
 */
export function setAuthCookie(name: "access" | "refresh", value: string) {
  // A copy an earlier version scoped to a folder is listed before the `/` one
  // on this page -- longer paths come first -- and would be read instead of
  // the fresh token.
  for (const folder of visibleCookieFolders().slice(1)) {
    removeCookie(name, folder);
  }
  writeCookie(name, value, { ...authCookieOptions(), expires: rememberedUntil(value) });
}

export function clearAuthCookies() {
  for (const name of AUTH_COOKIES) {
    // The `/` cookie, and any copy an earlier version left above this page.
    for (const folder of visibleCookieFolders()) {
      removeCookie(name, folder);
    }
  }
}
