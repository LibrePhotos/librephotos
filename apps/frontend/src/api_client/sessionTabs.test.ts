import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { readOpenKey, writeOpenKey } from "../util/storage";
import { clearAuthCookies, setAuthCookie } from "./authCookies";
import {
  beginLogout,
  beginSession,
  expireSession,
  followOtherTabs,
  onSessionBoundary,
  sessionChangedElsewhere,
} from "./session";

const stubs = vi.hoisted(() => ({ reloads: { count: 0 }, pageLoads: [] as string[] }));

vi.mock("./pageLoad", () => ({
  loadPage: (url: string) => stubs.pageLoads.push(url),
  reloadPage: () => {
    stubs.reloads.count += 1;
  },
}));

const CHANNEL = "librephotos-session";
const ALICE = 7;
const BOB = 8;

let tokenCount = 0;
const jwt = (userId: number) => {
  tokenCount += 1;
  const payload = btoa(JSON.stringify({ user_id: userId, jti: tokenCount }));
  return `h.${payload.replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")}.s`;
};

function otherTab() {
  const channel = new BroadcastChannel(CHANNEL);
  const heard: unknown[] = [];
  let wake = () => {};
  channel.addEventListener("message", event => {
    heard.push(event.data);
    wake();
  });
  onTestFinished(() => channel.close());
  const next = () =>
    heard.length > 0
      ? Promise.resolve()
      : new Promise<void>(resolve => {
          wake = resolve;
        });
  return { heard, next, post: (user: number | null) => channel.postMessage({ user }) };
}

const signedInAs = (userId: number) => {
  const refresh = jwt(userId);
  setAuthCookie("refresh", refresh);
  setAuthCookie("access", jwt(userId));
  return refresh;
};

const thisTabShows = (userId: number) => {
  signedInAs(userId);
  let wake = () => {};
  const boundary = new Promise<void>(resolve => {
    wake = resolve;
  });
  const crossed = vi.fn<() => void>(() => wake());
  onTestFinished(onSessionBoundary(crossed));
  onTestFinished(followOtherTabs());
  return { crossed, boundary };
};

afterEach(() => {
  clearAuthCookies();
  stubs.reloads.count = 0;
  stubs.pageLoads.length = 0;
});

describe("the session boundary across tabs", () => {
  it("tells the other tabs who signed in", async () => {
    const tab = otherTab();
    beginSession(jwt(BOB));
    await tab.next();
    expect(tab.heard).toEqual([{ user: BOB }]);
  });

  it.each([
    ["a logout", true, () => beginLogout()],
    ["a session that ran out", false, (refresh: string) => void expireSession(async () => {}, refresh)],
  ])("tells the other tabs about %s as signed out", async (_name, loggedOut, boundary) => {
    const refresh = signedInAs(ALICE);
    const tab = otherTab();
    boundary(refresh);
    await tab.next();
    expect(tab.heard).toEqual([{ user: null, loggedOut }]);
  });

  it("ends this tab's session and loads the page again when another tab signs in as someone else", async () => {
    const { crossed, boundary } = thisTabShows(ALICE);

    otherTab().post(BOB);
    await boundary;

    expect(crossed).toHaveBeenCalledTimes(1);
    expect(stubs.reloads.count).toBe(1);
  });

  it("ends this tab's session and loads the page again when another tab signs out", async () => {
    const { crossed, boundary } = thisTabShows(ALICE);

    otherTab().post(null);
    await boundary;

    expect(crossed).toHaveBeenCalledTimes(1);
    expect(stubs.reloads.count).toBe(1);
  });

  it("keeps no key to come in again once another tab logged out", () => {
    thisTabShows(ALICE);
    writeOpenKey("unused");

    sessionChangedElsewhere({ user: BOB });
    expect(readOpenKey()).toBe("unused");

    sessionChangedElsewhere({ user: null, loggedOut: true });
    expect(readOpenKey()).toBeNull();
  });

  it("keeps the key of a window LibrePhotos just opened when the old sign-in of another tab runs out", () => {
    thisTabShows(ALICE);
    writeOpenKey("new window");

    sessionChangedElsewhere({ user: null, loggedOut: false });
    expect(stubs.reloads.count).toBe(1);
    expect(readOpenKey()).toBe("new window");

    sessionChangedElsewhere({ user: null, loggedOut: true });
    expect(stubs.reloads.count).toBe(1);
    expect(readOpenKey()).toBeNull();
  });

  it("keeps this tab as it is when the same user signs in again in another tab", () => {
    const { crossed } = thisTabShows(ALICE);

    sessionChangedElsewhere({ user: ALICE });
    expect(crossed).not.toHaveBeenCalled();
    expect(stubs.reloads.count).toBe(0);

    sessionChangedElsewhere({ user: BOB });
    expect(crossed).toHaveBeenCalledTimes(1);
    expect(stubs.reloads.count).toBe(1);

    sessionChangedElsewhere({ user: BOB });
    expect(crossed).toHaveBeenCalledTimes(1);
  });
  it("does not answer its own message", async () => {
    thisTabShows(ALICE);
    const tab = otherTab();
    beginSession(jwt(BOB));
    await tab.next();
    expect(stubs.reloads.count).toBe(0);
  });
});
