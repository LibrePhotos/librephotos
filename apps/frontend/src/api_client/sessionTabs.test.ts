import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { clearAuthCookies, setAuthCookie } from "./authCookies";
import { beginLogout, beginSession, expireSession, followOtherTabs, onSessionBoundary } from "./session";

const stubs = vi.hoisted(() => ({ reloads: { count: 0 }, pageLoads: [] as string[] }));

vi.mock("./pageLoad", () => ({
  loadPage: (url: string) => stubs.pageLoads.push(url),
  reloadPage: () => {
    stubs.reloads.count += 1;
  },
}));

const CHANNEL = "librephotos-session";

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
  return { heard, next, post: () => channel.postMessage("boundary") };
}

let refreshCount = 0;
const signedIn = () => {
  refreshCount += 1;
  setAuthCookie("refresh", `refresh-${refreshCount}`);
  setAuthCookie("access", `access-${refreshCount}`);
};

afterEach(() => {
  clearAuthCookies();
  stubs.reloads.count = 0;
  stubs.pageLoads.length = 0;
});

describe("the session boundary across tabs", () => {
  it.each([
    ["a sign-in", () => beginSession()],
    ["a logout", () => beginLogout()],
    ["a session that ran out", () => void expireSession(async () => {}, `refresh-${refreshCount}`)],
  ])("tells the other tabs about %s", async (_name, boundary) => {
    signedIn();
    const tab = otherTab();
    boundary();
    await tab.next();
    expect(tab.heard).toEqual(["boundary"]);
  });

  it("ends this tab's session and loads the page again when another tab crosses a boundary", async () => {
    const crossed = vi.fn<() => void>();
    onTestFinished(onSessionBoundary(crossed));
    let reloaded = () => {};
    const reloadedOnce = new Promise<void>(resolve => {
      reloaded = resolve;
    });
    onTestFinished(onSessionBoundary(() => reloaded()));
    onTestFinished(followOtherTabs());

    otherTab().post();
    await reloadedOnce;

    expect(crossed).toHaveBeenCalledTimes(1);
    expect(stubs.reloads.count).toBe(1);
  });

  it("does not answer its own message", async () => {
    signedIn();
    onTestFinished(followOtherTabs());
    const tab = otherTab();
    beginSession();
    await tab.next();
    expect(stubs.reloads.count).toBe(0);
  });
});
