import { beforeEach, describe, expect, it } from "vitest";
import { readOpenKey, readWindowReset } from "../util/storage";
import { takeWindowAddress } from "./ownWindow";

const KEY = "1796400000.0123abcd.89ef";

function openWindow(address: string): string {
  window.history.replaceState(null, "", address);
  takeWindowAddress();
  return window.location.pathname + window.location.search + window.location.hash;
}

beforeEach(() => {
  sessionStorage.clear();
});

describe("the address of a window the program opened", () => {
  it("gives its key to this tab and shows no trace of it", () => {
    expect(openWindow(`/#open=${KEY}`)).toBe("/");
    expect(readOpenKey()).toBe(KEY);
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it("keeps the page and its query", () => {
    expect(openWindow(`/search/dog?sort=date#open=${KEY}`)).toBe("/search/dog?sort=date");
  });

  it("goes to the page for a new password without its token in the address, and not in with an older key", () => {
    openWindow(`/#open=${KEY}`);

    expect(openWindow("/#password=MQ.abc-123")).toBe("/password-reset/program");
    expect(readWindowReset()).toBe("MQ.abc-123");
    expect(readOpenKey()).toBeNull();
  });

  it("leaves every other address alone", () => {
    for (const address of ["/", "/admin#admin-users", "/#open=", "/#open=a/b", "/#password=MQ", "/#password=../x.y"]) {
      expect(openWindow(address)).toBe(address);
    }
    expect(readOpenKey()).toBeNull();
    expect(readWindowReset()).toBeNull();
  });
});
