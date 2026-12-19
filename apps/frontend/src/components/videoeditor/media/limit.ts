export type Limiter = <T>(task: () => Promise<T>, signal?: AbortSignal) => Promise<T>;

export function abortError(): DOMException {
  return new DOMException("aborted", "AbortError");
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function createLimiter(concurrency: number): Limiter {
  let running = 0;
  const waiting: Array<() => void> = [];
  const release = () => {
    running -= 1;
    waiting.shift()?.();
  };
  const acquire = (signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      if (signal?.aborted) return reject(abortError());
      if (running < concurrency) {
        running += 1;
        return resolve();
      }
      const start = () => {
        signal?.removeEventListener("abort", onAbort);
        running += 1;
        resolve();
      };
      const onAbort = () => {
        const index = waiting.indexOf(start);
        if (index >= 0) waiting.splice(index, 1);
        reject(abortError());
      };
      waiting.push(start);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  return async (task, signal) => {
    await acquire(signal);
    try {
      return await task();
    } finally {
      release();
    }
  };
}
