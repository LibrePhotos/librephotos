import type { ApiClient } from "@librephotos/api-client/core";
import { describe, expect, it } from "vitest";
import type { ServerAccount } from "../viewer/source";
import { PageLoader, ResultCache, type Load, type LoaderDeps } from "./pageLoader";

type Deferred<T> = { promise: Promise<T>; resolve(value: T): void; reject(error: unknown): void };

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function clientOf(account: ServerAccount): ApiClient {
  const refuse = async () => {
    throw new Error("not in this test");
  };
  return { request: refuse, get: refuse, post: refuse, patch: refuse, delete: refuse, getBlob: refuse, resolveBaseUrl: () => account.server };
}

const settled = () => new Promise(resolve => setTimeout(resolve, 0));

function world(initial: ServerAccount | null) {
  const state = { account: initial, clients: [] as ServerAccount[] };
  const deps: LoaderDeps = {
    account: () => state.account,
    clientFor: account => {
      state.clients.push(account);
      return clientOf(account);
    },
  };
  return { state, deps };
}

const A: ServerAccount = { server: "http://h:8000", userId: 1 };
const B: ServerAccount = { server: "http://h:8000", userId: 2 };

describe("a server page's loader", () => {
  it("shows nothing to load while signed out", () => {
    const { deps } = world(null);
    const loader = new PageLoader<string>("k", async () => "x", deps);
    loader.start();
    expect(loader.snapshot()).toEqual({ status: "signed-out" });
  });

  it("asks with the client of the account it started under and shows the answer", async () => {
    const { deps, state } = world(A);
    const loader = new PageLoader<string>("k", async api => api.resolveBaseUrl(), deps);
    loader.start();
    expect(loader.snapshot()).toEqual({ status: "loading", partial: null });
    await settled();
    expect(loader.snapshot()).toEqual({ status: "ready", data: "http://h:8000" });
    expect(state.clients).toEqual([A]);
  });

  it("drops an answer that arrives after the account changed", async () => {
    const { deps, state } = world(A);
    const answer = deferred<string>();
    const loader = new PageLoader<string>("k", () => answer.promise, deps);
    loader.start();
    state.account = B;
    answer.resolve("A's albums");
    await settled();
    expect(loader.snapshot()).toEqual({ status: "loading", partial: null });
  });

  it("drops the parts and the answer of a load it was stopped or restarted for", async () => {
    const { deps } = world(A);
    const first = deferred<string>();
    const emits: ((p: string) => void)[] = [];
    let calls = 0;
    const load: Load<string> = (_api, emit) => {
      emits.push(emit);
      calls++;
      return calls === 1 ? first.promise : Promise.resolve("second");
    };
    const loader = new PageLoader<string>("k", load, deps);
    loader.start();
    loader.start();
    await settled();
    emits[0]?.("old part");
    first.resolve("first");
    await settled();
    expect(loader.snapshot()).toEqual({ status: "ready", data: "second" });
    loader.stop();
    emits[1]?.("late part");
    expect(loader.snapshot()).toEqual({ status: "ready", data: "second" });
  });

  it("shows the parts as they come, then the whole", async () => {
    const { deps } = world(A);
    const answer = deferred<string>();
    let emit: (p: string) => void = () => undefined;
    const loader = new PageLoader<string>(
      "k",
      (_api, e) => {
        emit = e;
        return answer.promise;
      },
      deps,
    );
    loader.start();
    emit("12 of 40");
    expect(loader.snapshot()).toEqual({ status: "loading", partial: "12 of 40" });
    answer.resolve("40");
    await settled();
    expect(loader.snapshot()).toEqual({ status: "ready", data: "40" });
  });

  it("shows an error, and keeps what it showed before when a reload fails", async () => {
    const { deps } = world(A);
    const cache = new ResultCache<string>();
    const failing = new PageLoader<string>("k", () => Promise.reject(new Error("offline")), deps, cache);
    failing.start();
    await settled();
    expect(failing.snapshot().status).toBe("error");

    new PageLoader<string>("k", async () => "albums", deps, cache).start();
    await settled();
    const again = new PageLoader<string>("k", () => Promise.reject(new Error("offline")), deps, cache);
    expect(again.snapshot()).toEqual({ status: "ready", data: "albums" });
    again.start();
    await settled();
    expect(again.snapshot()).toEqual({ status: "ready", data: "albums" });
  });

  it("never shows one account's cached page to another", async () => {
    const { deps, state } = world(A);
    const cache = new ResultCache<string>();
    new PageLoader<string>("k", async () => "A's albums", deps, cache).start();
    await settled();
    state.account = B;
    const forB = new PageLoader<string>("k", () => new Promise<string>(() => undefined), deps, cache);
    expect(forB.snapshot()).toEqual({ status: "loading", partial: null });
    state.account = A;
    expect(new PageLoader<string>("k", async () => "", deps, cache).snapshot()).toEqual({ status: "loading", partial: null });
  });
});

describe("the result cache", () => {
  it("keeps the newest entries", () => {
    const cache = new ResultCache<number>(2);
    cache.set("a", "1", 1);
    cache.set("a", "2", 2);
    cache.set("a", "3", 3);
    expect(cache.get("a", "1")).toBeUndefined();
    expect(cache.get("a", "3")).toBe(3);
  });

  it("forgets everything", () => {
    const cache = new ResultCache<number>();
    cache.set("a", "1", 1);
    cache.forget();
    expect(cache.get("a", "1")).toBeUndefined();
  });
});
