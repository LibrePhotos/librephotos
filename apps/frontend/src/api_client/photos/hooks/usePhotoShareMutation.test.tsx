import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useToggleUserAlbumPublicMutation } from "../../albums/hooks/useToggleUserAlbumPublicMutation";
import { LinkClosedError } from "../../linkWrites";
import { usePhotoShareMutation } from "./usePhotoShareMutation";

vi.mock("../../../service/notifications", () => ({ notification: { error: () => {}, saveFailed: () => {} } }));

type Body = { action?: string; expires_at?: string | null; val_public?: boolean; only_if_open?: boolean };

const isBody = (value: unknown): value is Body => typeof value === "object" && value !== null;

let open = true;
let held: Array<() => void> = [];
let hold = false;
let bodies: Body[] = [];
let asked: string[] = [];
let root: ReturnType<typeof createRoot>;
let photoShare: ReturnType<typeof usePhotoShareMutation>;
let albumLink: ReturnType<typeof useToggleUserAlbumPublicMutation>;

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

const linkClosed = () =>
  new Response(
    JSON.stringify({
      errors: [{ field: null, message: "The link was revoked; nothing was changed.", code: "link_closed" }],
    }),
    { status: 409, headers: { "Content-Type": "application/json" } }
  );

const share = () => ({
  enabled: open,
  slug: open ? "abc" : null,
  url: open ? "/public/p/abc" : null,
  expires_at: null,
});

async function server(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input);
  asked.push(url);
  if (url.includes("share/list")) {
    return json({
      results: open ? [{ ...share(), created_at: "2026-12-04T00:00:00Z", photo_id: "p", image_hash: "h" }] : [],
    });
  }
  if (url.includes("user/list")) return json({ results: [{ ...ALBUM, public: open }], count: 1, next: null });
  const body: unknown = JSON.parse(String(init?.body));
  if (!isBody(body)) throw new Error("no body");
  bodies.push(body);
  if (hold) await new Promise<void>(resolve => held.push(resolve));
  if (body.only_if_open && !open) return linkClosed();
  open = body.val_public ?? body.action !== "disable";
  return json(body.action ? { status: true, share: share() } : { status: true, album: { ...ALBUM, public: open } });
}

const ALBUM = {
  id: 7,
  title: "Trip",
  cover_photo: null,
  photo_count: 0,
  owner: { id: 1, username: "o", first_name: "", last_name: "" },
  shared_to: [],
  created_on: "2026-12-04T00:00:00Z",
  favorited: false,
};

beforeEach(async () => {
  open = true;
  hold = false;
  held = [];
  bodies = [];
  asked = [];
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("fetch", server);
  function Host() {
    photoShare = usePhotoShareMutation();
    albumLink = useToggleUserAlbumPublicMutation({ reportsErrors: true });
    return null;
  }
  root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <Host />
      </QueryClientProvider>
    )
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const settle = () => act(async () => void (await new Promise(resolve => setTimeout(resolve, 20))));

async function answerAll() {
  hold = false;
  while (held.length) {
    held.shift()?.();
    await settle();
  }
}

const IN_A_WEEK = "2026-12-11T00:00:00Z";
const IN_A_MONTH = "2027-01-04T00:00:00Z";

describe("a photo's public link", () => {
  it("is revoked when expiry changes were still on their way", async () => {
    hold = true;
    const changes = [IN_A_WEEK, IN_A_MONTH].map(expiresAt =>
      photoShare.mutateAsync({ photoId: "p", action: "enable", expiresAt }).catch(() => undefined)
    );
    await settle();
    const revoked = photoShare.mutateAsync({ photoId: "p", action: "disable" });
    await settle();
    await answerAll();
    await Promise.all([...changes, revoked]);

    expect(open).toBe(false);
    expect(bodies.at(-1)?.action).toBe("disable");
    expect(bodies.filter(body => body.expires_at)).toHaveLength(1);
  });

  it.each([
    ["an expiry change", { photoId: "p", action: "enable", expiresAt: IN_A_WEEK }],
    ["a replace", { photoId: "p", action: "rotate" }],
  ] as const)("stays revoked after %s in a window that still showed it", async (_name, request) => {
    open = false;

    await expect(photoShare.mutateAsync(request)).rejects.toThrow(LinkClosedError);

    expect(open).toBe(false);
    expect(bodies).toEqual([expect.objectContaining({ only_if_open: true })]);
  });

  it("stays revoked when it is revoked elsewhere while a change is on its way (#3296)", async () => {
    hold = true;
    const change = photoShare.mutateAsync({ photoId: "p", action: "enable", expiresAt: IN_A_WEEK });
    const refused = expect(change).rejects.toThrow(LinkClosedError);
    await settle();
    expect(bodies).toHaveLength(1);

    open = false;
    await answerAll();
    await refused;

    expect(open).toBe(false);
  });

  it("is made when the dialog opens on a photo without one", async () => {
    open = false;
    await photoShare.mutateAsync({ photoId: "p", action: "enable" });

    expect(open).toBe(true);
  });
});

describe("an album's public link", () => {
  it("is off when its settings were still being saved", async () => {
    hold = true;
    const saved = albumLink.mutateAsync({ albumId: "7", public: true, slug: "trip" }).catch(() => undefined);
    await settle();
    const off = albumLink.mutateAsync({ albumId: "7", public: false });
    await settle();
    await answerAll();
    await Promise.all([saved, off]);

    expect(open).toBe(false);
  });

  it("stays off after a save in a window that still showed it as public", async () => {
    open = false;
    const save = albumLink.mutateAsync({ albumId: "7", public: true, expires_at: IN_A_WEEK });

    await expect(save).rejects.toThrow(LinkClosedError);
    expect(open).toBe(false);
  });

  it("is saved without loading the list of albums first (#3296)", async () => {
    await albumLink.mutateAsync({ albumId: "7", public: true, slug: "trip" });

    expect(asked.filter(url => url.includes("user/list"))).toEqual([]);
    expect(bodies).toEqual([expect.objectContaining({ slug: "trip", only_if_open: true })]);
  });

  it("stays off when it is turned off elsewhere while a save is on its way (#3296)", async () => {
    hold = true;
    const save = albumLink.mutateAsync({ albumId: "7", public: true, expires_at: IN_A_WEEK });
    const refused = expect(save).rejects.toThrow(LinkClosedError);
    await settle();

    open = false;
    await answerAll();
    await refused;

    expect(open).toBe(false);
  });

  it("is turned on by its switch", async () => {
    open = false;
    await albumLink.mutateAsync({ albumId: "7", public: true });

    expect(open).toBe(true);
  });
});
