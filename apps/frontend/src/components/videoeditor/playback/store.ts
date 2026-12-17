export type Store<T> = Readonly<{
  get: () => T;
  subscribe: (listener: () => void) => () => void;
}>;

export type WritableStore<T> = Store<T> & Readonly<{ set: (value: T) => void }>;

export function createStore<T>(initial: T, same: (a: T, b: T) => boolean = Object.is): WritableStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: next => {
      if (same(value, next)) return;
      value = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
