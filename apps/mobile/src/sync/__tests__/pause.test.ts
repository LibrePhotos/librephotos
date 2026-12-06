import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { createAdaptiveYield } from "../activity";
import { createPause } from "../pause";
import { syncAll } from "../orchestrator";
import { resetBootReclaimForTests } from "../jobs/worker";
import { FakeSource, emptyStore, photoItem } from "./fake-source";

function appThat(active: boolean) {
  const listeners: (() => void)[] = [];
  const app = { active };
  const pause = createPause({ isActive: () => app.active, onChange: (listener) => void listeners.push(listener) });
  const leave = () => {
    app.active = false;
    for (const listener of listeners) listener();
  };
  return { pause, leave };
}

describe("pauses while the OS runs no JavaScript timers", () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] }));
  afterEach(() => jest.useRealTimers());

  it("waits for a timer while the app is open", async () => {
    const { pause } = appThat(true);
    let over = false;
    void pause(100).then(() => (over = true));
    await jest.advanceTimersByTimeAsync(99);
    expect(over).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(over).toBe(true);
  });

  it("goes on at once when the app is not open, and when it is left during a pause", async () => {
    await appThat(false).pause(100);
    const { pause, leave } = appThat(true);
    const paused = pause(100);
    leave();
    await paused;
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe("a pass in a process the app was never opened in", () => {
  let t: TestDb;
  const { setTimeout } = globalThis;
  beforeEach(() => {
    t = createTestDb();
    resetBootReclaimForTests();
  });
  afterEach(() => {
    globalThis.setTimeout = setTimeout;
    t.close();
  });

  it("runs every job although no timer fires", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1", { image_hash: "h1" })];
    const set = jest.spyOn(globalThis, "setTimeout");

    const result = await syncAll(t.db, new FakeSource(store), {
      yield: createAdaptiveYield({ sleep: appThat(false).pause }),
    });

    expect(result.applied).toBeGreaterThan(0);
    expect(result.jobs.stoppedReason).toBe("drained");
    expect(set).not.toHaveBeenCalled();
    set.mockRestore();
  });
});
