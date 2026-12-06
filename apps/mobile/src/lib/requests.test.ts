import { isNetworkFailure } from "@librephotos/api-client";
import { expireRequests, limited, REQUEST_LIMIT_MS, RequestStoppedError, untilStopped } from "./requests";

const never = () => new Promise<never>(() => undefined);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("ends a request at its limit as a network failure, and tells the fetch", async () => {
  let given: AbortSignal | undefined;
  const failed = limited(undefined, (signal) => {
    given = signal;
    return never();
  }).catch((error: unknown) => error);

  await jest.advanceTimersByTimeAsync(REQUEST_LIMIT_MS);

  expect(isNetworkFailure(await failed)).toBe(true);
  expect(given?.aborted).toBe(true);
});

it("ends a request that is over its limit when asked, where the timer does not fire", async () => {
  const failed = limited(undefined, never).catch((error: unknown) => error);
  const recent = limited(undefined, never, 2 * REQUEST_LIMIT_MS);
  const started = Date.now();

  expireRequests(started + REQUEST_LIMIT_MS - 1);
  expireRequests(started + REQUEST_LIMIT_MS);

  expect(isNetworkFailure(await failed)).toBe(true);
  await expect(Promise.race([recent, Promise.resolve("still waiting")])).resolves.toBe("still waiting");
});

it("ends with the run, also when the work itself ignores the signal, and sends nothing after it", async () => {
  const run = new AbortController();
  const failed = untilStopped(run.signal, never).catch((error: unknown) => error);
  run.abort();

  expect(await failed).toBeInstanceOf(RequestStoppedError);
  const send = jest.fn(never);
  await expect(limited(run.signal, send)).rejects.toBeInstanceOf(RequestStoppedError);
  expect(send).not.toHaveBeenCalled();
});

it("passes an answer on and forgets the request", async () => {
  await expect(limited(undefined, async () => 5)).resolves.toBe(5);
  expect(jest.getTimerCount()).toBe(0);
});
