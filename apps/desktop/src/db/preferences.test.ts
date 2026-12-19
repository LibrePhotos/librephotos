import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREFERENCES,
  createPreferenceStore,
  parsePreferences,
  parseStamped,
  resolveScheme,
  type PreferenceBackend,
} from "./preferences";

function memoryBackend(initial: string | null = null) {
  let value = initial;
  let release: () => void = () => undefined;
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  const backend: PreferenceBackend & { stored(): string | null; release(): void; hold: boolean } = {
    hold: false,
    read: async () => {
      if (backend.hold) await gate;
      return value;
    },
    write: async raw => {
      value = raw;
    },
    stored: () => value,
    release: () => release(),
  };
  return backend;
}

const stamped = (colorScheme: string, at: number) => JSON.stringify({ colorScheme, slideshowSeconds: 5, at });

function memoryStorage(initial: string | null = null) {
  const values = new Map<string, string>();
  if (initial !== null) values.set("lp-desktop-preferences", initial);
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("parsePreferences", () => {
  it("falls back to Auto and 5 seconds for missing or unknown values", () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences("not json")).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences('{"colorScheme":"sepia","slideshowSeconds":7}')).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences('{"colorScheme":"light","slideshowSeconds":30}')).toEqual({
      colorScheme: "light",
      slideshowSeconds: 30,
      showMemories: true,
      language: "system",
    });
  });

  it("keeps English, German or French as the language and falls back to the system one", () => {
    expect(parsePreferences('{"language":"de"}').language).toBe("de");
    expect(parsePreferences('{"language":"en"}').language).toBe("en");
    expect(parsePreferences('{"language":"fr"}').language).toBe("fr");
    expect(parsePreferences('{"language":"it"}').language).toBe("system");
  });

  it("keeps the memories row on unless it was turned off", () => {
    expect(parsePreferences('{"showMemories":false}').showMemories).toBe(false);
    expect(parsePreferences('{"showMemories":"no"}').showMemories).toBe(true);
  });
});

describe("resolveScheme", () => {
  it("follows the system only on Auto", () => {
    expect(resolveScheme("auto", true)).toBe("dark");
    expect(resolveScheme("auto", false)).toBe("light");
    expect(resolveScheme("light", true)).toBe("light");
    expect(resolveScheme("dark", false)).toBe("dark");
  });
});

describe("createPreferenceStore", () => {
  it("keeps a change, tells listeners and reads it back after a restart", () => {
    const storage = memoryStorage();
    const store = createPreferenceStore(storage);
    let told = 0;
    store.subscribe(() => told++);
    store.set({ slideshowSeconds: 10 });
    store.set({ colorScheme: "dark" });
    expect(told).toBe(2);
    expect(createPreferenceStore(storage).get()).toEqual({ colorScheme: "dark", slideshowSeconds: 10, showMemories: true, language: "system" });
  });

  it("refuses an interval the settings do not offer", () => {
    const store = createPreferenceStore(memoryStorage());
    store.set({ slideshowSeconds: 4 });
    expect(store.get().slideshowSeconds).toBe(5);
  });

  it("keeps working when storage throws", () => {
    const store = createPreferenceStore({
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    });
    store.set({ colorScheme: "light" });
    expect(store.get().colorScheme).toBe("light");
  });
});

describe("the app database copy", () => {
  it("wins over a newer-looking empty mirror, so a moved or reset profile keeps the choice", async () => {
    const store = createPreferenceStore(memoryStorage(), () => 100);
    await store.connect(memoryBackend(stamped("light", 50)));
    expect(store.get().colorScheme).toBe("light");
  });

  it("wins when both copies carry the same time", async () => {
    const store = createPreferenceStore(memoryStorage(), () => 100);
    await store.connect(memoryBackend(stamped("light", 0)));
    expect(store.get().colorScheme).toBe("light");
  });

  it("is updated from the mirror when a write was lost before a crash", async () => {
    const backend = memoryBackend(stamped("light", 50));
    const store = createPreferenceStore(memoryStorage(stamped("dark", 60)), () => 100);
    await store.connect(backend);
    await store.flushed();
    expect(store.get().colorScheme).toBe("dark");
    expect(parseStamped(backend.stored())?.value.colorScheme).toBe("dark");
  });

  it("is written on every change once connected", async () => {
    let clock = 10;
    const backend = memoryBackend();
    const store = createPreferenceStore(memoryStorage(), () => clock);
    await store.connect(backend);
    clock = 20;
    store.set({ colorScheme: "dark" });
    store.set({ slideshowSeconds: 15 });
    await store.flushed();
    expect(parseStamped(backend.stored())).toEqual({ value: { colorScheme: "dark", slideshowSeconds: 15, showMemories: true, language: "system" }, at: 21 });
  });

  it("is left alone when it cannot be read, so a reset profile does not overwrite it", async () => {
    const backend = memoryBackend(stamped("light", 50));
    backend.read = async () => {
      throw new Error("database busy");
    };
    const store = createPreferenceStore(memoryStorage(), () => 100);
    await store.connect(backend);
    await store.flushed();
    expect(parseStamped(backend.stored())?.value.colorScheme).toBe("light");
  });

  it("does not undo a change made while it was being read", async () => {
    const backend = memoryBackend(stamped("light", 50));
    backend.hold = true;
    const store = createPreferenceStore(memoryStorage(), () => 10);
    const connecting = store.connect(backend);
    store.set({ colorScheme: "dark" });
    backend.release();
    await connecting;
    await store.flushed();
    expect(store.get().colorScheme).toBe("dark");
    expect(parseStamped(backend.stored())?.value.colorScheme).toBe("dark");
  });
});
