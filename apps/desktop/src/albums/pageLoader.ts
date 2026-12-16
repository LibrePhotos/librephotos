import type { ApiClient } from "@librephotos/api-client/core";
import { t } from "../i18n";
import type { ServerAccount } from "../viewer/source";

export type PageState<T> =
  | { status: "signed-out" }
  | { status: "loading"; partial: T | null }
  | { status: "error"; error: unknown }
  | { status: "ready"; data: T };

export type Load<T> = (api: ApiClient, emit: (partial: T) => void, live: () => boolean) => Promise<T>;

export const accountKeyOf = (account: ServerAccount | null): string | null =>
  account === null ? null : `${account.server}|${account.userId}`;

export class Cancelled extends Error {
  constructor() {
    super(t("errors.loadCancelled"));
    this.name = "Cancelled";
  }
}

type Watcher<T> = {
  partial(value: T): void;
  ready(value: T): void;
  failed(error: unknown): void;
};

export class Flight<T> {
  partial: T | null = null;
  readonly account: string;
  private readonly watchers = new Set<Watcher<T>>();
  private readonly keepers: { resolve(value: T): void; reject(error: unknown): void }[] = [];
  private ended = false;
  private readonly accountLive: () => boolean;
  private readonly onEnd: (flight: Flight<T>, value: T | undefined) => void;

  constructor(
    account: string,
    accountLive: () => boolean,
    onEnd: (flight: Flight<T>, value: T | undefined) => void,
  ) {
    this.account = account;
    this.accountLive = accountLive;
    this.onEnd = onEnd;
  }

  live = (): boolean => !this.ended && this.accountLive() && (this.watchers.size > 0 || this.keepers.length > 0);

  run(load: Load<T>, api: ApiClient): void {
    const emit = (value: T) => {
      if (!this.live()) return;
      this.partial = value;
      for (const w of this.watchers) w.partial(value);
    };
    load(api, emit, this.live).then(
      value => {
        if (!this.live()) return this.cancel();
        this.finish(value);
        for (const w of this.watchers) w.ready(value);
        for (const k of this.keepers) k.resolve(value);
      },
      (error: unknown) => {
        if (!this.live()) return this.cancel();
        this.finish(undefined);
        for (const w of this.watchers) w.failed(error);
        for (const k of this.keepers) k.reject(error);
      },
    );
  }

  private finish(value: T | undefined): void {
    this.ended = true;
    this.onEnd(this, value);
  }

  watch(watcher: Watcher<T>): void {
    this.watchers.add(watcher);
  }

  unwatch(watcher: Watcher<T>): void {
    this.watchers.delete(watcher);
    if (this.watchers.size === 0 && this.keepers.length === 0) this.cancel();
  }

  keep(): Promise<T> {
    if (this.ended) return Promise.reject(new Cancelled());
    return new Promise<T>((resolve, reject) => this.keepers.push({ resolve, reject }));
  }

  cancel(): void {
    if (this.ended) return;
    this.finish(undefined);
    for (const k of this.keepers) k.reject(new Cancelled());
  }
}

export class ResultCache<T> {
  private readonly entries = new Map<string, { value: T; weight: number }>();
  private readonly flights = new Map<string, Flight<T>>();
  private account: string | null = null;
  private total = 0;
  private readonly limit: number;
  private readonly weigh: (value: T) => number;

  constructor(limit = 32, weigh: (value: T) => number = () => 1) {
    this.limit = limit;
    this.weigh = weigh;
  }

  private follow(account: string | null): void {
    if (account === this.account) return;
    this.forget();
    this.account = account;
  }

  get(account: string | null, key: string): T | undefined {
    this.follow(account);
    return this.entries.get(key)?.value;
  }

  weight(): number {
    return this.total;
  }

  set(account: string | null, key: string, value: T): void {
    this.follow(account);
    this.drop(key);
    const weight = this.weigh(value);
    this.entries.set(key, { value, weight });
    this.total += weight;
    for (const old of this.entries.keys()) {
      if (this.total <= this.limit || old === key) break;
      this.drop(old);
    }
  }

  private drop(key: string): void {
    const entry = this.entries.get(key);
    if (entry === undefined) return;
    this.entries.delete(key);
    this.total -= entry.weight;
  }

  flight(account: string, key: string, accountLive: () => boolean): { flight: Flight<T>; fresh: boolean } {
    this.follow(account);
    const running = this.flights.get(key);
    if (running !== undefined) return { flight: running, fresh: false };
    const flight = new Flight<T>(account, accountLive, (ended, value) => {
      if (this.flights.get(key) === ended) this.flights.delete(key);
      if (value !== undefined && this.account === ended.account) this.set(ended.account, key, value);
    });
    this.flights.set(key, flight);
    return { flight, fresh: true };
  }

  forget(): void {
    const running = [...this.flights.values()];
    this.flights.clear();
    this.entries.clear();
    this.total = 0;
    this.account = null;
    for (const f of running) f.cancel();
  }
}

export type LoaderDeps = {
  account(): ServerAccount | null;
  clientFor(account: ServerAccount): ApiClient;
};

export class PageLoader<T> {
  private state: PageState<T>;
  private readonly listeners = new Set<() => void>();
  private readonly key: string;
  private readonly load: Load<T>;
  private readonly deps: LoaderDeps;
  private readonly cache: ResultCache<T>;
  private joined: { flight: Flight<T>; watcher: Watcher<T> } | null = null;

  constructor(key: string, load: Load<T>, deps: LoaderDeps, cache: ResultCache<T>) {
    this.key = key;
    this.load = load;
    this.deps = deps;
    this.cache = cache;
    this.state = this.initial();
  }

  private initial(): PageState<T> {
    const account = this.deps.account();
    if (account === null) return { status: "signed-out" };
    const cached = this.cache.get(accountKeyOf(account), this.key);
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
    this.stop();
    const account = this.deps.account();
    if (account === null) {
      this.set({ status: "signed-out" });
      return;
    }
    const accountKey = accountKeyOf(account) ?? "";
    const cached = this.cache.get(accountKey, this.key);
    let api: ApiClient;
    try {
      api = this.deps.clientFor(account);
    } catch (error) {
      this.set(cached === undefined ? { status: "error", error } : { status: "ready", data: cached });
      return;
    }
    const { flight, fresh } = this.cache.flight(accountKey, this.key, () => accountKeyOf(this.deps.account()) === accountKey);
    this.set(cached === undefined ? { status: "loading", partial: flight.partial } : { status: "ready", data: cached });
    const watcher: Watcher<T> = {
      partial: value => {
        if (this.state.status !== "ready") this.set({ status: "loading", partial: value });
      },
      ready: data => this.set({ status: "ready", data }),
      failed: error => {
        if (cached === undefined) this.set({ status: "error", error });
      },
    };
    flight.watch(watcher);
    this.joined = { flight, watcher };
    if (fresh) flight.run(this.load, api);
  }

  keep(): Promise<T> {
    if (this.state.status === "ready") return Promise.resolve(this.state.data);
    return this.joined?.flight.keep() ?? Promise.reject(new Cancelled());
  }

  stop(): void {
    const joined = this.joined;
    this.joined = null;
    joined?.flight.unwatch(joined.watcher);
  }
}
