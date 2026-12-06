import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const SCRIPT = readFileSync("public/closed-page.js", "utf-8");
const PAGE = "http://localhost:8000/albums";
const HEALTH = "/api/healthz";
const CLOSED = new Response("LibrePhotos is closed");

type Opening = {
  request: { url: string; mode: string };
  respondWith: (answer: Promise<Response>) => void;
  waitUntil: (work: Promise<unknown>) => void;
};

const network = vi.fn<(request: { url: string } | string) => Promise<Response>>();
const unregister = vi.fn<() => Promise<boolean>>();
const forget = vi.fn<(name: string) => Promise<boolean>>();

function worker() {
  const listeners: Record<string, (opening: Opening) => void> = {};
  const scope = {
    addEventListener: (type: string, listener: (opening: Opening) => void) => {
      listeners[type] = listener;
    },
    registration: { unregister },
  };
  const caches = { match: async () => CLOSED, delete: forget };
  runInNewContext(SCRIPT, { self: scope, caches, fetch: network });
  return listeners;
}

async function open(mode = "navigate") {
  const shown: Promise<Response>[] = [];
  const work: Promise<unknown>[] = [];
  worker().fetch?.({
    request: { url: PAGE, mode },
    respondWith: answer => shown.push(answer),
    waitUntil: more => work.push(more),
  });
  const answer = await shown[0];
  await Promise.all(work);
  return answer;
}

function answers(health: () => Promise<Response>, page: () => Promise<Response> = async () => new Response("page")) {
  network.mockImplementation(request => (request === HEALTH ? health() : page()));
}

const refused = () => Promise.reject(new TypeError("Failed to fetch"));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("the worker that shows the page for a closed LibrePhotos", () => {
  it("shows it when nothing answers, and stays", async () => {
    answers(refused, refused);
    expect(await open()).toBe(CLOSED);
    expect(unregister).not.toHaveBeenCalled();
  });

  it.each([{ status: "ok" }, { status: "ok", closing: true }])("stays while LibrePhotos answers %j", async health => {
    answers(async () => Response.json(health));
    expect(await (await open())?.text()).toBe("page");
    expect(unregister).not.toHaveBeenCalled();
  });

  it("stays when LibrePhotos ends right after the page", async () => {
    answers(refused);
    await open();
    expect(unregister).not.toHaveBeenCalled();
  });

  it.each([
    ["a page for every address", () => new Response("<!doctype html><title>Another program</title>")],
    ["not found", () => new Response("Not Found", { status: 404 })],
    ["other JSON", () => Response.json({ detail: "Not Found" })],
    ["JSON that says nothing", () => Response.json(null)],
  ])("goes away when another program answers with %s", async (_name, health) => {
    answers(async () => health());
    expect(await (await open())?.text()).toBe("page");
    expect(unregister).toHaveBeenCalledOnce();
    expect(forget).toHaveBeenCalledWith("librephotos-closed-page");
  });

  it("leaves everything but opening a page alone", async () => {
    expect(await open("cors")).toBeUndefined();
    expect(network).not.toHaveBeenCalled();
  });
});
