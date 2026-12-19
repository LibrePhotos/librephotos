import { useSyncExternalStore } from "react";

export type ColorScheme = "light" | "dark" | "auto";
export type ResolvedScheme = "light" | "dark";

export const COLOR_SCHEMES: readonly ColorScheme[] = ["light", "dark", "auto"];
export const SLIDESHOW_SECONDS: readonly number[] = [3, 5, 10, 15, 30];

export type LanguageChoice = "system" | "en" | "de" | "fr";
export const LANGUAGE_CHOICES: readonly LanguageChoice[] = ["system", "en", "de", "fr"];

export type Preferences = { colorScheme: ColorScheme; slideshowSeconds: number; showMemories: boolean; language: LanguageChoice };

export const DEFAULT_PREFERENCES: Preferences = { colorScheme: "auto", slideshowSeconds: 5, showMemories: true, language: "system" };

export const PREFERENCES_KEY = "desktop_preferences";
const STORAGE_KEY = "lp-desktop-preferences";

export type Stamped = { value: Preferences; at: number };

type KeyValueStore = { getItem(key: string): string | null; setItem(key: string, value: string): void };

export type PreferenceBackend = { read(): Promise<string | null>; write(raw: string): Promise<void> };

const isScheme = (v: unknown): v is ColorScheme => typeof v === "string" && (COLOR_SCHEMES as readonly string[]).includes(v);
const isSeconds = (v: unknown): v is number => typeof v === "number" && SLIDESHOW_SECONDS.includes(v);
const isLanguage = (v: unknown): v is LanguageChoice => typeof v === "string" && (LANGUAGE_CHOICES as readonly string[]).includes(v);

function readObject(raw: string | null): object | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}

function pickPreferences(source: object | null): Preferences {
  if (!source) return DEFAULT_PREFERENCES;
  const scheme: unknown = Reflect.get(source, "colorScheme");
  const seconds: unknown = Reflect.get(source, "slideshowSeconds");
  const memories: unknown = Reflect.get(source, "showMemories");
  const language: unknown = Reflect.get(source, "language");
  return {
    colorScheme: isScheme(scheme) ? scheme : DEFAULT_PREFERENCES.colorScheme,
    slideshowSeconds: isSeconds(seconds) ? seconds : DEFAULT_PREFERENCES.slideshowSeconds,
    showMemories: typeof memories === "boolean" ? memories : DEFAULT_PREFERENCES.showMemories,
    language: isLanguage(language) ? language : DEFAULT_PREFERENCES.language,
  };
}

export function parsePreferences(raw: string | null): Preferences {
  return pickPreferences(readObject(raw));
}

export function parseStamped(raw: string | null): Stamped | null {
  const source = readObject(raw);
  if (!source) return null;
  const at: unknown = Reflect.get(source, "at");
  return { value: pickPreferences(source), at: typeof at === "number" && Number.isFinite(at) ? at : 0 };
}

const serialize = (stamped: Stamped) => JSON.stringify({ ...stamped.value, at: stamped.at });

export function resolveScheme(choice: ColorScheme, systemDark: boolean): ResolvedScheme {
  if (choice === "auto") return systemDark ? "dark" : "light";
  return choice;
}

function browserStorage(): KeyValueStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function mirror(storage: KeyValueStore | null, stamped: Stamped): void {
  try {
    storage?.setItem(STORAGE_KEY, serialize(stamped));
  } catch {
    return;
  }
}

export function createPreferenceStore(storage: KeyValueStore | null, now: () => number = Date.now) {
  let current: Stamped = parseStamped(storage?.getItem(STORAGE_KEY) ?? null) ?? { value: DEFAULT_PREFERENCES, at: 0 };
  let edits = 0;
  let backend: PreferenceBackend | null = null;
  let writes: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();

  const publish = (next: Stamped) => {
    current = next;
    mirror(storage, next);
    for (const fn of listeners) fn();
  };
  const save = (stamped: Stamped) => {
    const target = backend;
    if (!target) return;
    const raw = serialize(stamped);
    writes = writes.then(() => target.write(raw)).catch(() => undefined);
  };

  const get = () => current.value;
  const set = (patch: Partial<Preferences>) => {
    edits++;
    const next = { value: pickPreferences({ ...current.value, ...patch }), at: Math.max(now(), current.at + 1) };
    publish(next);
    save(next);
  };
  const connect = async (target: PreferenceBackend) => {
    backend = target;
    const seen = edits;
    let raw: string | null;
    try {
      raw = await target.read();
    } catch {
      return;
    }
    if (edits !== seen) return;
    const stored = parseStamped(raw);
    if (!stored || stored.at < current.at) save(current);
    else if (serialize(stored) !== serialize(current)) publish(stored);
  };
  const flushed = () => writes;
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  return { get, set, connect, flushed, subscribe };
}

const store = createPreferenceStore(browserStorage());

export const preferences = store.get;
export const setPreferences = store.set;
export const connectPreferences = store.connect;
export const onPreferencesChange = store.subscribe;

export function usePreferences(): Preferences {
  return useSyncExternalStore(store.subscribe, store.get);
}
