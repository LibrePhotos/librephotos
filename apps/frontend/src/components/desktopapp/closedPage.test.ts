import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closedPageHtml, dropClosedPage, keepClosedPage } from "./closedPage";

const TEXTS = {
  language: "de",
  tab: "Geschlossen",
  title: 'LibrePhotos <ist> "zu"',
  text: "Klicke auf das Symbol & warte.",
};

const put = vi.fn<(page: string, answer: Response) => Promise<void>>();
const open = vi.fn<(name: string) => Promise<{ put: typeof put }>>();
const forget = vi.fn<(name: string) => Promise<boolean>>();
const register = vi.fn<(script: string) => Promise<void>>();
const unregister = vi.fn<() => Promise<boolean>>();
const getRegistration = vi.fn<() => Promise<unknown>>();

beforeEach(() => {
  vi.clearAllMocks();
  open.mockResolvedValue({ put });
  vi.stubGlobal("caches", { open, delete: forget });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register, getRegistration } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("the page for a LibrePhotos that is not open", () => {
  it("has the texts as text, in their language", () => {
    const page = new DOMParser().parseFromString(closedPageHtml(TEXTS), "text/html");
    expect(page.documentElement.lang).toBe("de");
    expect(page.title).toBe(TEXTS.tab);
    expect(page.querySelector("h1")?.textContent).toBe(TEXTS.title);
    expect(page.querySelector("p")?.textContent).toBe(TEXTS.text);
  });

  it("is kept before the script that shows it is registered", async () => {
    await keepClosedPage(TEXTS);
    expect(put).toHaveBeenCalledWith("/closed-page", expect.any(Response));
    expect(await put.mock.calls[0]?.[1].text()).toContain('<html lang="de">');
    expect(register).toHaveBeenCalledWith("/closed-page.js");
    expect(put.mock.invocationCallOrder[0]).toBeLessThan(register.mock.invocationCallOrder[0] ?? 0);
  });

  it("goes away where LibrePhotos is not the desktop program", async () => {
    getRegistration.mockResolvedValue({ active: { scriptURL: "http://localhost:8000/closed-page.js" }, unregister });
    await dropClosedPage();
    expect(unregister).toHaveBeenCalledOnce();
    expect(forget).toHaveBeenCalledOnce();
  });

  it("leaves another program's worker alone", async () => {
    getRegistration.mockResolvedValue({ active: { scriptURL: "http://localhost:8000/sw.js" }, unregister });
    await dropClosedPage();
    getRegistration.mockResolvedValue(undefined);
    await dropClosedPage();
    expect(unregister).not.toHaveBeenCalled();
  });

  it("does nothing in a browser without workers, such as another device on the network", async () => {
    Reflect.deleteProperty(navigator, "serviceWorker");
    await keepClosedPage(TEXTS);
    await dropClosedPage();
    expect(open).not.toHaveBeenCalled();
  });
});
