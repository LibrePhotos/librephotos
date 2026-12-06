import { markNetworkFailure, withRequest, type ApiClient } from "@librephotos/api-client";

export const REQUEST_LIMIT_MS = 2 * 60_000;

type OpenRequest = { deadline: number; expire: () => void };

const open = new Set<OpenRequest>();

export function expireRequests(now = Date.now()): void {
  for (const request of open) if (now >= request.deadline) request.expire();
}

export class RequestStoppedError extends Error {
  constructor() {
    super("The request was stopped.");
    this.name = "RequestStoppedError";
  }
}

function tooLong(): Error {
  const error = new Error("The server did not answer in time.");
  markNetworkFailure(error);
  return error;
}

export async function limited<T>(
  signal: AbortSignal | null | undefined,
  send: (signal: AbortSignal) => Promise<T>,
  limitMs = REQUEST_LIMIT_MS
): Promise<T> {
  if (signal?.aborted) throw new RequestStoppedError();
  const own = new AbortController();
  let end: (error: Error) => void = () => undefined;
  const ended = new Promise<never>((_resolve, reject) => {
    end = (error) => {
      reject(error);
      own.abort();
    };
  });
  const stop = () => end(new RequestStoppedError());
  const request: OpenRequest = { deadline: Date.now() + limitMs, expire: () => end(tooLong()) };
  const timer = Number.isFinite(limitMs) ? setTimeout(request.expire, limitMs) : undefined;
  signal?.addEventListener("abort", stop, { once: true });
  open.add(request);
  try {
    return await Promise.race([send(own.signal), ended]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
    open.delete(request);
  }
}

export function untilStopped<T>(
  signal: AbortSignal | undefined,
  work: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  return limited(signal, work, Infinity);
}

export function runClient(client: ApiClient, signal: AbortSignal | undefined): ApiClient {
  return withRequest(client, (endpoint, options) =>
    limited(signal, (own) => client.request(endpoint, { ...options, signal: own }))
  );
}
