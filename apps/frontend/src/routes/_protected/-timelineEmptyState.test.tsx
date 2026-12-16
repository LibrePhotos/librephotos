/**
 * An empty timeline sent every user to Library to scan, but only an admin can
 * set a user's scan folder: a regular user without one hit "Scan directory not
 * configured" there. They are pointed at what others shared with them instead,
 * on the timeline and on the other lists a scan fills (Photos, Videos,
 * Screenshots, Recently Added).
 *
 * The leading "-" keeps the TanStack router plugin from treating this file as a route.
 */
import type { ImportJob, LibraryPreparation } from "@librephotos/api-client";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";

const stubs = vi.hoisted(() => ({
  components: {} as Record<string, React.ComponentType | undefined>,
  auth: undefined as { access: { is_admin: boolean } } | undefined,
  user: undefined as { scan_directory: string; photo_count?: number } | undefined,
  emptyStateConfig: undefined as
    | { title?: string; description: string; actionLink?: string; progress?: { current: number; target: number } }
    | undefined,
  openImports: [] as ImportJob[],
  // One stable result, like a real query: a fresh array per render would loop
  // the routes' "flatten the groups" effect.
  emptyTimeline: { data: [], isLoading: false, refetch: () => {} },
  emptyRecent: { data: { results: [], date: null }, status: "success" },
  preparation: undefined as LibraryPreparation | undefined,
  upload: "ready" as "off" | "no_scan_directory" | "ready",
  scan: vi.fn<() => void>(),
  // The timeline's filter reads the URL; a bare "/" is the saved default.
  search: {},
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: (path: string) => (options?: { component?: React.ComponentType }) => {
    stubs.components[path] = options?.component;
    return {};
  },
  useNavigate: () => () => {},
  useSearch: ({ select }: { select: (search: Record<string, unknown>) => unknown }) => select(stubs.search),
}));
vi.mock("../../api_client/albums/hooks", () => ({
  useFetchDateAlbumsQuery: () => stubs.emptyTimeline,
  useDateAlbumDayPages: () => () => {},
}));
vi.mock("../../api_client/user/hooks/usePhotoOrder", () => ({
  usePhotoOrder: () => ({ order: "newest", ready: true }),
}));
vi.mock("../../api_client/search/hooks", () => ({
  useSearchPhotosQuery: () => ({ data: undefined, isPending: false, isError: false, isFetching: false }),
}));
vi.mock("../../api_client/photos/hooks/useFetchRecentlyAddedPhotosQuery", () => ({
  useFetchRecentlyAddedPhotosQuery: () => stubs.emptyRecent,
}));
vi.mock("../../api_client/auth/hooks", () => ({ useAccessToken: () => ({ data: stubs.auth }) }));
vi.mock("../../api_client/user/hooks/useCurrentUserSelfDetailsQuery", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user }),
}));
// The timeline's filter waits for the user's saved default (none here).
vi.mock("../../api_client/user/hooks", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user }),
  useSaveTimelineFilterMutation: () => ({ mutateAsync: () => Promise.resolve() }),
  useRefreshUserSelfDetails: () => () => {},
}));
vi.mock("../../components/upload/UploadContext", async importOriginal => ({
  ...(await importOriginal<typeof import("../../components/upload/UploadContext")>()),
  useOptionalUploadProcessing: () => ({ openImports: stubs.openImports }),
}));
vi.mock("../../api_client/jobs/hooks", () => ({
  useLibraryPreparationQuery: () => ({ data: stubs.preparation, isLoading: false, failureCount: 0 }),
  useScanPhotosMutation: () => ({ mutate: stubs.scan, isPending: false }),
}));
vi.mock("../../components/upload/useCanUpload", () => ({ useCanUpload: () => stubs.upload }));
// Pulls in the slideshow and its lightbox, which these tests never open.
vi.mock("../../components/memories/MemoriesStrip", () => ({ MemoriesStrip: () => null }));
vi.mock("../../components/photolist/PhotoListView", () => ({
  PhotoListView: ({ emptyStateConfig }: { emptyStateConfig?: typeof stubs.emptyStateConfig }) => {
    stubs.emptyStateConfig = emptyStateConfig;
    return null;
  },
}));

beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await i18n.changeLanguage("en");
  // The cold import of the routes takes seconds, longer when the suite runs in parallel
  await import("./index");
  await import("./photos");
  await import("./videos");
  await import("./screenshots");
  await import("./recent");
  await import("./documents");
}, 30_000);

beforeEach(() => {
  stubs.emptyStateConfig = undefined;
  stubs.openImports = [];
  stubs.preparation = undefined;
});

async function renderRoute(path: string) {
  const Component = defined(stubs.components[path]);
  const root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(<Component />);
  });
  act(() => root.unmount());
  return defined(stubs.emptyStateConfig);
}

describe.each([
  "/_protected/",
  "/_protected/photos",
  "/_protected/videos",
  "/_protected/screenshots",
  "/_protected/recent",
])("the empty %s list", path => {
  it("points a user without a scan folder at what was shared with them", async () => {
    stubs.auth = { access: { is_admin: false } };
    stubs.user = { scan_directory: "" };

    const config = await renderRoute(path);

    expect(config.description).toBe(i18n.t("emptystate.photos.noscandirectory"));
    expect(config.actionLink).toBe("/sharing/withme/albums");
  });

  it("still sends users with a scan folder, and admins, to Library", async () => {
    stubs.auth = { access: { is_admin: false } };
    stubs.user = { scan_directory: "/photos/mara" };
    expect((await renderRoute(path)).actionLink).toBe("/library");

    stubs.auth = { access: { is_admin: true } };
    stubs.user = { scan_directory: "" };
    expect((await renderRoute(path)).actionLink).toBe("/library");
  });
});

const WATCHED = [
  [
    "/_protected/",
    "emptystate.photos.description",
    "Photos you copy into your photo folder appear here by themselves.",
  ],
  [
    "/_protected/photos",
    "emptystate.photos.description",
    "Photos you copy into your photo folder appear here by themselves.",
  ],
  [
    "/_protected/recent",
    "emptystate.recent.description",
    "Photos you copy into your photo folder appear here by themselves.",
  ],
  [
    "/_protected/videos",
    "emptystate.videos.description",
    "Videos you copy into your photo folder appear here by themselves.",
  ],
  [
    "/_protected/screenshots",
    "emptystate.screenshots.description",
    "Screenshots you copy into your photo folder appear here by themselves.",
  ],
  [
    "/_protected/documents",
    "emptystate.documents.description",
    "Photos of receipts, letters and other paper that you copy into your photo folder appear here by themselves. You can also mark a photo as a document in its details.",
  ],
] as const;

const idle = (watch: Partial<NonNullable<LibraryPreparation["watch"]>> | undefined): LibraryPreparation => ({
  scan: { state: "idle", current: 0, target: 0, last_finished_job: "a" },
  folder_problem: null,
  recognition: { state: "ready", current: 0, target: 0 },
  download: null,
  watch: watch && { on: true, network: false, limited: false, looked_at: null, ...watch },
});

describe.each(WATCHED)("the empty %s list of a watched library", (path, scanDescription, copied) => {
  beforeEach(() => {
    stubs.auth = { access: { is_admin: true } };
    stubs.user = { scan_directory: "/photos/mara", photo_count: 2 };
    stubs.upload = "ready";
  });

  it("says what copied into the photo folder appears there by itself", async () => {
    stubs.preparation = idle({});

    const config = await renderRoute(path);

    expect(config.description).toBe(copied);
    expect(config.actionLink).toBe("/library");
  });

  it("says how long it can take when the folders are looked at only now and then", async () => {
    stubs.preparation = idle({ limited: true });
    expect((await renderRoute(path)).description).toBe(
      `${copied} This can take up to an hour. To see them sooner, click Look for new photos now in Library.`
    );

    stubs.preparation = idle({ network: true });
    expect((await renderRoute(path)).description).toBe(
      `${copied} From a folder on a network drive this can take up to 6 hours. To see them sooner, click Look for new photos now in Library.`
    );
  });

  it("tells a user who cannot reach the photo folder to upload", async () => {
    stubs.auth = { access: { is_admin: false } };
    stubs.preparation = idle({ network: true });

    const description = (await renderRoute(path)).description;

    expect(description).toContain("upload appear here by themselves.");
    expect(description).not.toContain("photo folder");

    stubs.upload = "off";
    expect((await renderRoute(path)).description).toBe(
      `${copied} From a folder on a network drive this can take up to 6 hours. To see them sooner, click Look for new photos now in Library.`
    );
  });

  it("asks for a scan while the watch is off, and on a server without one", async () => {
    stubs.preparation = { ...idle(undefined), watch: { on: false, network: false, limited: false, looked_at: null } };
    expect((await renderRoute(path)).description).toBe(i18n.t(scanDescription));

    stubs.preparation = idle(undefined);
    expect((await renderRoute(path)).description).toBe(i18n.t(scanDescription));
  });
});

describe("the empty timeline while uploads are imported (#2739)", () => {
  it("says the uploads are on their way, like a running scan", async () => {
    stubs.auth = { access: { is_admin: false } };
    stubs.user = { scan_directory: "/photos/mara" };
    stubs.openImports = [
      {
        id: 3,
        job_id: "j1",
        queued_at: "2026-10-22T10:00:00Z",
        started_at: "2026-10-22T10:00:00Z",
        finished_at: null,
        finished: false,
        failed: false,
        cancelled: false,
        job_type: 20,
        job_type_str: "Import Uploads",
        started_by: { id: 1, username: "mara", first_name: "", last_name: "" },
        progress_current: 2,
        progress_target: 5,
        result: { stages: {} },
      },
    ];

    const config = await renderRoute("/_protected/");

    expect(config.title).toBe(i18n.t("emptystate.importing.title"));
    expect(config.progress).toEqual({ current: 2, target: 5 });
  });
});

const reading = (overrides: Partial<LibraryPreparation["scan"]> = {}): LibraryPreparation => ({
  scan: { state: "running", current: 3, target: 8, last_finished_job: null, ...overrides },
  folder_problem: null,
  recognition: { state: "ready", current: 0, target: 0 },
  download: null,
});

describe.each([
  "/_protected/photos",
  "/_protected/videos",
  "/_protected/screenshots",
  "/_protected/documents",
  "/_protected/recent",
])("the empty %s list and the first scan", path => {
  beforeEach(() => {
    stubs.auth = { access: { is_admin: true } };
    stubs.user = { scan_directory: "/photos/mara", photo_count: 2 };
  });

  it("says that the photos are being read, and how far it is", async () => {
    stubs.preparation = reading();
    const config = await renderRoute(path);
    expect(config.title).toBe("Reading your photos");
    expect(config.description).toBe(
      "LibrePhotos is still reading your photos. What belongs on this page appears by itself."
    );
    expect(config.progress).toMatchObject({ current: 3, target: 8 });
    expect(config.actionLink).toBeUndefined();
  });

  it("says when the drive with the photos is not connected", async () => {
    stubs.user = { scan_directory: "/photos/mara", photo_count: 0 };
    stubs.preparation = {
      ...reading({ state: "idle", current: 0, target: 0, last_finished_job: "a" }),
      folder_problem: "drive_not_connected",
    };
    const config = await renderRoute(path);
    expect(config.title).toBe("The drive with your photos is not connected");
    expect(config.description).toContain("/photos/mara");
  });

  it("stays as it is during a later scan of a library with photos", async () => {
    stubs.preparation = reading({ last_finished_job: "a" });
    expect((await renderRoute(path)).actionLink).toBe("/library");
  });
});
