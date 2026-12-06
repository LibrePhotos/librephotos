export type ScrollTopStore = Readonly<{
  get: () => number;
  set: (scrollTop: number) => void;
  subscribe: (listener: () => void) => () => void;
}>;

export function createScrollTopStore(): ScrollTopStore {
  let current = 0;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: scrollTop => {
      if (scrollTop === current) return;
      current = scrollTop;
      for (const listener of listeners) listener();
    },
    subscribe: listener => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
