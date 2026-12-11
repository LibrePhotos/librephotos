import type { ApiClient } from "@librephotos/api-client/core";
import type { ServerAccount } from "../viewer/source";

export type PageState<T> =
  | { status: "signed-out" }
  | { status: "loading"; partial: T | null }
  | { status: "error"; error: unknown }
  | { status: "ready"; data: T };

export type Load<T> = (api: ApiClient, emit: (partial: T) => void, live: () => boolean) => Promise<T>;

export const accountKeyOf = (account: ServerAccount | null): string | null =>
  account === null ? null : `${account.server}|${account.userId}`;

export class ResultCache<T> {
  private readonly entries = new Map<string, T>();
  private account: string | null = null;
  private readonly max: number;

  constructor(max = 32) {
    this.max = max;
  }

  private follow(account: string | null): void {
    if (account === this.account) return;
    this.entries.clear();
    this.account = account;
  }

  get(account: string | null, key: string): T | undefined {
    this.follow(account);
    return this.entries.get(key);
  }

  set(account: string | null, key: string, value: T): void {
    this.follow(account);
    this.entries.delete(key);
    this.entries.set(key, value);
    for (const old of this.entries.keys()) {
      if (this.entries.size <= this.max) break;
      this.entries.delete(old);
    }
  }

  forget(): void {
    this.entries.clear();
    this.account = null;
  }
}

export type LoaderDeps = {
  account(): ServerAccount | null;
  clientFor(account: ServerAccount): ApiClient;
};

export class PageLoader<T> {
  private seq = 0;
  private state: PageState<T>;
  private readonly listeners = new Set<() => void>();
  private readonly key: string;
  private readonly load: Load<T>;
  private readonly deps: LoaderDeps;
  private readonly cache: ResultCache<T> | null;

  constructor(key: string, load: Load<T>, deps: LoaderDeps, cache: ResultCache<T> | null = null) {
    this.key = key;
    this.load = load;
    this.deps = deps;
    this.cache = cache;
    this.state = this.initial();
  }

  private initial(): PageState<T> {
    const account = this.deps.account();
    if (account === null) return { status: "signed-out" };
    const cached = this.cache?.get(accountKeyOf(account), this.key);
    return cached === undefined ? { status: "loading", partial: null } : { status: "ready", data: cached };
  }

  snapshot = (): PageState<T> => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(next: PageState<T>): void {
    this.state = next;
    for (const l of this.listeners) l();
  }

  start(): void {
    const mine = ++this.seq;
    const account = this.deps.account();
    if (account === null) {
      this.set({ status: "signed-out" });
      return;
    }
    const accountKey = accountKeyOf(account);
    const live = () => mine === this.seq && accountKeyOf(this.deps.account()) === accountKey;
    const cached = this.cache?.get(accountKey, this.key);
    this.set(cached === undefined ? { status: "loading", partial: null } : { status: "ready", data: cached });
    const emit = (partial: T) => {
      if (live() && this.state.status !== "ready") this.set({ status: "loading", partial });
    };
    let api: ApiClient;
    try {
      api = this.deps.clientFor(account);
    } catch (error) {
      this.set({ status: "error", error });
      return;
    }
    this.load(api, emit, live).then(
      data => {
        if (!live()) return;
        this.cache?.set(accountKey, this.key, data);
        this.set({ status: "ready", data });
      },
      (error: unknown) => {
        if (!live()) return;
        if (cached === undefined) this.set({ status: "error", error });
      },
    );
  }

  stop(): void {
    this.seq++;
  }
}
