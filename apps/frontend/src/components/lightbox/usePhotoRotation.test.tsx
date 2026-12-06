import { photoKeys } from "@librephotos/api-client";
import { QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "../../api_client/api";
import { defined } from "../../util/defined.test-utils";
import { makePhoto } from "./photoFixture.test-utils";
import { ASK_AGAIN_AFTER_MS } from "./photoTurns";
import { usePhotoRotation } from "./usePhotoRotation";

vi.mock("../../service/notifications/toast", () => ({
  toast: { success: () => {}, warning: () => {}, error: () => {}, hide: () => {} },
}));
vi.mock("../../api_client/urls", () => ({ serverAddress: "" }));

type Answer = "taken" | "refused" | "failed" | "lost";
type Request = { answer: (how: Answer) => Promise<void>; land: () => void };

const WHOLE_WATCH_MS = ASK_AGAIN_AFTER_MS.reduce<number>((sum, ms) => sum + ms, 0) + 100;

let quarterTurns = 0;
let rendered: number | undefined;
let sent: unknown[] = [];
let detailsAsked = 0;
let online = true;
let requests: Request[] = [];
let photos = 0;
let root: ReturnType<typeof createRoot>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function askToRotate(): Promise<Response> {
  return new Promise((resolve, reject) => {
    const land = () => void (quarterTurns += 1);
    requests.push({
      land,
      answer: async how => {
        await act(async () => {
          if (how === "taken") land();
          if (how === "lost") reject(new TypeError("Failed to fetch"));
          else if (how === "refused") resolve(json({ errors: [{ field: "detail", message: "no" }] }, 409));
          else if (how === "failed") resolve(json({ errors: [{ field: "detail", message: "broken" }] }, 500));
          else
            resolve(
              json({
                status: true,
                image_hash: "x",
                local_orientation: 6,
                turn_state: `render-${quarterTurns}`,
                picture_pending: pictureTurns() !== quarterTurns,
                last_modified: "2026-12-04",
              })
            );
          await vi.advanceTimersByTimeAsync(20);
        });
      },
    });
  });
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  quarterTurns = 0;
  rendered = undefined;
  sent = [];
  detailsAsked = 0;
  online = true;
  requests = [];
  photos += 1;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.includes("rotate")) {
      sent.push(JSON.parse(String(init?.body)));
      return askToRotate();
    }
    if (!online) throw new TypeError("Failed to fetch");
    if (url.includes("/photos/")) detailsAsked += 1;
    return json({ ...makePhoto(), thumbnail_revision: pictureTurns(), turn_state: `render-${quarterTurns}` });
  });
  root = createRoot(document.createElement("div"));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function openViewer() {
  const own = `photo-${photos}`;
  let hook: ReturnType<typeof usePhotoRotation> | undefined;
  let picture: { address: string; quarterTurns: number } | undefined;
  const cached = new Map<string, number>();
  function Viewer({ hash }: { hash: string }) {
    hook = usePhotoRotation(hash);
    return null;
  }
  queryClient.setQueryData(photoKeys.detail(own), {
    ...makePhoto(),
    thumbnail_revision: quarterTurns,
    turn_state: `render-${quarterTurns}`,
  });
  const show = async (hash: string) => {
    await act(async () =>
      root.render(
        <QueryClientProvider client={queryClient}>
          <Viewer key={hash} hash={hash} />
        </QueryClientProvider>
      )
    );
    await load(hash);
  };
  const load = async (hash = own) => {
    const address = `${hash}?v=${defined(hook).imageCacheKey}`;
    if (picture?.address === address) return;
    const content = cached.get(address) ?? pictureTurns();
    cached.set(address, content);
    picture = { address, quarterTurns: content };
    await act(async () => defined(hook).onImageLoad());
  };
  await show(own);
  return {
    photo: own,
    turn: () => act(async () => defined(hook).rotate(90)),
    load,
    leave: () => show("another"),
    comeBack: () => show(own),
    wait: (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms))),
    zoomsOnPreview: () => defined(hook).turnedSinceDetails,
    version: () => defined(hook).imageCacheKey,
    shown: () => (defined(picture).quarterTurns * 90 + defined(hook).rotationAngle) % 360,
  };
}

const request = (index: number) => defined(requests[index]);
const pictureTurns = () => rendered ?? quarterTurns;
const onTheServer = () => (quarterTurns * 90) % 360;

describe("the rotation preview", () => {
  it("shows the server's picture when one of two quick turns is refused", async () => {
    const viewer = await openViewer();
    await viewer.turn();
    await viewer.turn();
    await request(0).answer("taken");
    await request(1).answer("refused");
    await viewer.load();

    expect(onTheServer()).toBe(90);
    expect(viewer.shown()).toBe(90);
  });

  it("shows the server's picture when the answer to a turn is lost", async () => {
    const viewer = await openViewer();
    await viewer.turn();
    request(0).land();
    await request(0).answer("lost");
    await viewer.load();

    expect(viewer.shown()).toBe(90);
  });

  it("keeps the turn on screen while the server may still make it, and shows the server's picture then", async () => {
    const viewer = await openViewer();
    await viewer.turn();
    await request(0).answer("lost");
    await viewer.wait(5_000);
    await viewer.load();
    expect(viewer.shown()).toBe(90);

    request(0).land();
    await viewer.wait(WHOLE_WATCH_MS);
    await viewer.load();
    expect(viewer.version()).toBeGreaterThan(0);
    expect(viewer.shown()).toBe(90);
  });

  it("shows both turns when the one whose answer was lost comes after the other", async () => {
    const viewer = await openViewer();
    await viewer.turn();
    await viewer.turn();
    await request(0).answer("taken");
    await request(1).answer("lost");
    await viewer.load();
    request(1).land();
    await viewer.wait(WHOLE_WATCH_MS);
    await viewer.load();

    expect(viewer.shown()).toBe(180);
  });

  it("turns back after a turn the server failed at, and shows it when the server repairs it", async () => {
    const viewer = await openViewer();
    await viewer.turn();
    await request(0).answer("failed");
    expect(viewer.shown()).toBe(0);

    request(0).land();
    await viewer.wait(WHOLE_WATCH_MS);
    await viewer.load();
    expect(viewer.shown()).toBe(90);
  });

  it("turns back, loads nothing and asks nothing after a refusal", async () => {
    const viewer = await openViewer();
    await viewer.turn();
    await request(0).answer("refused");
    const asked = detailsAsked;
    await viewer.wait(WHOLE_WATCH_MS);

    expect(viewer.shown()).toBe(0);
    expect(viewer.version()).toBe(0);
    expect(viewer.zoomsOnPreview()).toBe(false);
    expect(detailsAsked).toBe(asked);
  });

  it("zooms on the preview only until the photo's details know the turn", async () => {
    const viewer = await openViewer();
    expect(viewer.zoomsOnPreview()).toBe(false);
    await viewer.turn();
    expect(viewer.zoomsOnPreview()).toBe(true);
    await request(0).answer("taken");
    await viewer.load();
    expect(viewer.zoomsOnPreview()).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(10);
      queryClient.setQueryData(photoKeys.detail(viewer.photo), { ...makePhoto(), thumbnail_revision: 1 });
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(viewer.zoomsOnPreview()).toBe(false);
    expect(viewer.version()).toBeGreaterThan(0);
  });

  it("keeps the turn made while the turned picture is loading", async () => {
    const viewer = await openViewer();
    await viewer.turn();
    await request(0).answer("taken");
    await viewer.turn();
    await viewer.load();

    expect(viewer.shown()).toBe(180);
    await request(1).answer("taken");
    await viewer.load();
    expect(viewer.shown()).toBe(180);
  });

  it("loads the picture after the last answer, in whatever order the answers come", async () => {
    const viewer = await openViewer();
    await viewer.turn();
    await viewer.turn();
    await request(1).answer("taken");
    await viewer.load();
    await request(0).answer("taken");
    await viewer.load();

    expect(onTheServer()).toBe(180);
    expect(viewer.shown()).toBe(180);
  });

  it("shows the turned picture when the user comes back to the photo", async () => {
    const viewer = await openViewer();
    await viewer.turn();
    await request(0).answer("taken");
    await viewer.load();
    await viewer.leave();
    await viewer.comeBack();

    expect(viewer.shown()).toBe(90);
  });

  it("shows the turned picture when the answer came after the user had left the photo", async () => {
    const viewer = await openViewer();
    await viewer.turn();
    await viewer.leave();
    await request(0).answer("taken");
    await viewer.comeBack();

    expect(viewer.shown()).toBe(90);
  });

  it("shows a turn made elsewhere that was still being rendered when the answer came (#3297)", async () => {
    const viewer = await openViewer();
    rendered = 0;
    await viewer.turn();
    quarterTurns += 1;
    await request(0).answer("taken");
    await viewer.load();
    await viewer.wait(1_500);
    rendered = quarterTurns;
    await viewer.wait(WHOLE_WATCH_MS);
    await viewer.load();

    expect(onTheServer()).toBe(180);
    expect(viewer.shown()).toBe(180);
  });

  it("names the turn it starts from, except while another turn is on its way (#3267)", async () => {
    const viewer = await openViewer();
    await viewer.turn();
    await viewer.turn();
    await request(0).answer("taken");
    await request(1).answer("taken");
    await viewer.load();
    await viewer.turn();

    expect(sent).toEqual([
      { image_hash: viewer.photo, angle: -90, from_turn_state: "render-0" },
      { image_hash: viewer.photo, angle: -90 },
      { image_hash: viewer.photo, angle: -90, from_turn_state: "render-2" },
    ]);
  });

  it("keeps the picture and turns back when the server cannot be reached", async () => {
    const viewer = await openViewer();
    online = false;
    await viewer.turn();
    await request(0).answer("lost");
    await viewer.wait(WHOLE_WATCH_MS);
    await viewer.load();

    expect(viewer.shown()).toBe(0);
  });
});
