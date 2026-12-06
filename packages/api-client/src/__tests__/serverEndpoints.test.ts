/**
 * The statistics, server and service endpoints (issue #2347): the request each one sends and the
 * parsed answer, against what api/views/dataviz.py, server_info.py and services.py answered in a
 * test run. The web's statistics page and admin settings use them; mobile does not.
 */
import { describe, expect, it } from "vitest";
import * as endpoints from "../endpoints";
import { ServerStats, type LocationSunburst } from "../schemas";
import { createApiClient } from "../transport";
import { defined } from "./defined";
import locationSunburst from "./fixtures/locationSunburst.json";
import serverStats from "./fixtures/serverStats.json";
import { fakeServer } from "./harness";

const API = "https://demo.example.com/api";

const countStats = {
  num_photos: 12,
  num_missing_photos: 0,
  num_faces: 6,
  num_people: 2,
  num_unknown_faces: 1,
  num_labeled_faces: 3,
  num_inferred_faces: 2,
  num_albumauto: 1,
  num_albumdate: 4,
  num_albumuser: 1,
  num_screenshots: 1,
  num_documents: 0,
};

describe("statistics", () => {
  it.each([
    ["fetchCountStats", "/stats/", countStats, endpoints.fetchCountStats],
    [
      "fetchLocationSunburst",
      "/locationsunburst/",
      { name: "Places I've visited", children: [] },
      endpoints.fetchLocationSunburst,
    ],
    ["fetchPhotoMonthCounts", "/photomonthcounts/", [{ month: "2023-1", count: 3 }], endpoints.fetchPhotoMonthCounts],
    ["fetchPhotoDayCounts", "/photo-day-counts/", [{ day: "2023-01-04", count: 3 }], endpoints.fetchPhotoDayCounts],
    [
      "fetchSocialGraph",
      "/socialgraph/",
      { nodes: [{ id: "Alice", x: 1.5, y: -2 }], links: [{ source: "Alice", target: "Bob" }] },
      endpoints.fetchSocialGraph,
    ],
    [
      "fetchWordCloud",
      "/wordcloud/",
      { captions: [{ label: "beach", y: 3 }], people: [], locations: [{ label: "Berlin", y: 8 }] },
      endpoints.fetchWordCloud,
    ],
    [
      "fetchLocationTimeline",
      "/locationtimeline/",
      [{ data: [86400.5], color: "#56db8b", loc: "Berlin", start: 1683280800.0, end: 1683367200.5 }],
      endpoints.fetchLocationTimeline,
    ],
  ])("%s GETs %s", async (_name, path, answer, call) => {
    const { client, requests } = fakeServer(answer);
    await call(client);
    expect(defined(requests[0])).toMatchObject({ url: `${API}${path}`, method: "GET" });
  });

  it("keeps each place's photo count in the location tree (the chart shows it on the leaves)", async () => {
    const { client } = fakeServer(locationSunburst);
    const tree = await endpoints.fetchLocationSunburst(client);
    const leaves = (node: LocationSunburst): LocationSunburst[] =>
      node.children?.length ? node.children.flatMap(leaves) : [node];
    const counts = leaves(tree).map(leaf => leaf.value);
    expect(counts.length).toBeGreaterThan(0);
    expect(counts.every(count => typeof count === "number" && count > 0)).toBe(true);
  });

  it("reads the counts and drops the ones it does not show", async () => {
    const { client } = fakeServer(countStats);
    const counts = await endpoints.fetchCountStats(client);
    expect(counts.num_photos).toBe(12);
    expect(counts).not.toHaveProperty("num_screenshots");
  });
});

const updateStatus = {
  enabled: true,
  locked: false,
  status: "available",
  current: "1.4.0",
  latest: "1.5.0",
  update_available: true,
  notice: true,
  release_url: "https://github.com/LibrePhotos/librephotos/releases/tag/1.5.0",
  published_at: "2026-11-14T10:00:00Z",
  checked_at: "2026-11-15T06:12:00Z",
  error: null,
  install_type: "docker",
  how_to_update_url: "https://docs.librephotos.com/docs/installation/upgrading",
  skipped_release: null,
  snoozed_until: null,
};

describe("update check", () => {
  it("reads the stored result", async () => {
    const { client, requests } = fakeServer(updateStatus);
    const status = await endpoints.fetchUpdateStatus(client);
    expect(defined(requests[0])).toMatchObject({ url: `${API}/updates/`, method: "GET" });
    expect(status.latest).toBe("1.5.0");
  });

  it("keeps a state this client does not know", async () => {
    const { client } = fakeServer({ ...updateStatus, status: "paused" });
    await expect(endpoints.fetchUpdateStatus(client)).resolves.toMatchObject({ status: "paused" });
  });

  it("skips a release and shows it again", async () => {
    const { client, requests } = fakeServer({ ...updateStatus, status: "skipped", notice: false });
    const status = await endpoints.skipRelease(client, "1.5.0");
    expect(defined(requests[0])).toMatchObject({
      url: `${API}/updates/skip/`,
      method: "POST",
      body: { version: "1.5.0" },
    });
    expect(status.notice).toBe(false);
    await endpoints.skipRelease(client, "");
    expect(defined(requests[1]).body).toEqual({ version: "" });
  });

  it("closes the card for a week", async () => {
    const { client, requests } = fakeServer({ ...updateStatus, snoozed_until: "2026-11-22T10:00:00Z" });
    const status = await endpoints.snoozeUpdateNotice(client);
    expect(defined(requests[0])).toMatchObject({ url: `${API}/updates/snooze/`, method: "POST" });
    expect(status.snoozed_until).not.toBeNull();
  });

  it("reads an older server without the updater, and the updater's state", async () => {
    const install = {
      supported: true,
      reason: null,
      state: "downloading",
      version: "1.5.0",
      received_bytes: 42,
      total_bytes: 100,
      error: null,
      signature_checked: false,
    };
    const { client } = fakeServer({ ...updateStatus, install });
    await expect(endpoints.fetchUpdateStatus(client)).resolves.toMatchObject({ install });
    const older = fakeServer(updateStatus);
    expect((await endpoints.fetchUpdateStatus(older.client)).install).toBeUndefined();
  });

  it("downloads the newest release, then restarts into it (#2788)", async () => {
    const { client, requests } = fakeServer(updateStatus);
    await endpoints.installUpdate(client, "1.5.0");
    expect(defined(requests[0])).toMatchObject({
      url: `${API}/updates/install/`,
      method: "POST",
      body: { version: "1.5.0" },
    });
    await endpoints.restartToUpdate(client, true);
    expect(defined(requests[1])).toMatchObject({
      url: `${API}/updates/restart/`,
      method: "POST",
      body: { force: true },
    });
  });

  it("moves an unzipped Windows app to the installed version", async () => {
    const { client, requests } = fakeServer(updateStatus);
    await endpoints.moveToInstalled(client);
    expect(defined(requests[0])).toMatchObject({ url: `${API}/updates/move/`, method: "POST" });
  });

  it("reads the move fields, which older servers leave out", async () => {
    const install = {
      supported: true,
      reason: null,
      state: "ready",
      version: "1.7.0",
      received_bytes: 1,
      total_bytes: 1,
      error: null,
      signature_checked: false,
      kind: "move",
      layout: "portable",
      move_supported: true,
      move_reason: null,
    };
    const { client } = fakeServer({ ...updateStatus, install });
    await expect(endpoints.fetchUpdateStatus(client)).resolves.toMatchObject({ install });
  });
});

describe("server", () => {
  it("reads the build tag, also outside Docker where it is blank", async () => {
    const { client, requests } = fakeServer({ image_tag: "", git_hash: "05d973e83" });
    const tag = await endpoints.fetchImageTag(client);
    expect(defined(requests[0]).url).toBe(`${API}/imagetag/`);
    expect(tag.image_tag).toBe("");
  });

  it("reads the storage numbers", async () => {
    const { client, requests } = fakeServer({ total_storage: 100, used_storage: 60, free_storage: 40 });
    const storage = await endpoints.fetchStorageStats(client);
    expect(defined(requests[0]).url).toBe(`${API}/storagestats/`);
    expect(storage.free_storage).toBe(40);
  });

  it("reads, uses and dismisses the drive with the photos", async () => {
    const drive = {
      watching: true,
      switched_to: "",
      offers: [{ path: "F:\\", name: "F:", another_drive: false, photos_not_there: 0 }],
    };
    const { client, requests } = fakeServer(drive);
    expect(await endpoints.fetchPhotoDrive(client)).toEqual(drive);
    await endpoints.acceptPhotoDrive(client, "F:\\");
    await endpoints.dismissPhotoDriveNotice(client);
    expect(requests.map(request => [request.method, request.url])).toEqual([
      ["GET", `${API}/photo-drive/`],
      ["POST", `${API}/photo-drive/`],
      ["DELETE", `${API}/photo-drive/`],
    ]);
  });

  it("reads real server stats: no GPU gives empty strings, an empty library null minimums", async () => {
    const { client, requests } = fakeServer(serverStats);
    const stats = await endpoints.fetchServerStats(client);
    expect(defined(requests[0]).url).toBe(`${API}/serverstats/`);
    expect(stats.gpu_memory_in_mb).toBe("");
    expect(defined(stats.users[1]).album.min).toBeNull();
  });

  // These seven keys are always there (py-cpuinfo's up to 1.6.0, the server's own reader since),
  // and every other one is left out when the server cannot read it, or reads
  // as empty or 0: an ARM board without lscpu has no vendor, brand or flags, and a CPU whose model
  // number is 0 has no `model`.
  it("reads CPU info without a py-cpuinfo version (1.7.0 and later)", () => {
    const cpuInfo = {
      python_version: "3.14.9.final.0 (64 bit)",
      cpuinfo_version: [],
      cpuinfo_version_string: "",
      arch: "X86_64",
      bits: 64,
      count: 12,
      arch_string_raw: "AMD64",
      brand_raw: "AMD Ryzen 5 2600X Six-Core Processor",
    };
    expect(ServerStats.safeParse({ ...serverStats, cpu_info: cpuInfo }).success).toBe(true);
  });

  it("reads CPU info with only the keys that are always there", () => {
    const cpuInfo = {
      python_version: "3.11.9.final.0 (64 bit)",
      cpuinfo_version: [9, 0, 0],
      cpuinfo_version_string: "9.0.0",
      arch: "ARM_8",
      bits: 64,
      count: 4,
      arch_string_raw: "aarch64",
    };
    expect(ServerStats.safeParse({ ...serverStats, cpu_info: cpuInfo }).success).toBe(true);
  });

  it("takes a GPU's memory as a number", () => {
    const parsed = ServerStats.parse({
      ...serverStats,
      gpu_name: "NVIDIA GeForce GTX 1660 Ti",
      gpu_memory_in_mb: 6144,
    });
    expect(parsed.gpu_memory_in_mb).toBe(6144);
  });

  it("asks for the last lines of the log", async () => {
    const { client, requests } = fakeServer({ logs: "line 0\nline 1\n", count: 2 });
    const logs = await endpoints.fetchServerLogs(client, 100);
    expect(defined(requests[0]).url).toBe(`${API}/serverlogs/view?lines=100`);
    expect(logs.count).toBe(2);
  });

  it("downloads the whole log file as a blob", async () => {
    const { client, requests } = fakeServer("2026-10-12 10:00:00,000 INFO line 0");
    const file = await endpoints.fetchServerLogFile(client);
    expect(defined(requests[0]).url).toBe(`${API}/serverlogs`);
    expect(file).toBeInstanceOf(Blob);
  });
});

describe("services", () => {
  it("lists the services", async () => {
    const { client, requests } = fakeServer({ services: { thumbnail: 8003, ocr: 8012 } });
    const list = await endpoints.fetchServices(client);
    expect(defined(requests[0]).url).toBe(`${API}/services/`);
    expect(Object.keys(list.services)).toEqual(["thumbnail", "ocr"]);
  });

  it("reads a switched-off service's health", async () => {
    const answer = {
      service_name: "image_captioning",
      healthy: false,
      enabled: false,
      feature_flag: "FEATURE_CAPTIONS",
    };
    const { client, requests } = fakeServer(answer);
    const health = await endpoints.fetchServiceHealth(client, "image_captioning");
    expect(defined(requests[0]).url).toBe(`${API}/services/image_captioning/`);
    expect(health).toEqual(answer);
  });

  it("reads a backend's health answer from before the feature flags", async () => {
    const { client } = fakeServer({ service_name: "thumbnail", healthy: true });
    const health = await endpoints.fetchServiceHealth(client, "thumbnail");
    expect(health.enabled).toBeUndefined();
  });

  it("reads why a service cannot start", async () => {
    const answer = {
      service_name: "exif",
      healthy: false,
      enabled: true,
      feature_flag: null,
      port_conflict: "port 8010 is used by python.exe (process ID 4321)",
    };
    const { client } = fakeServer(answer);
    const health = await endpoints.fetchServiceHealth(client, "exif");
    expect(health.port_conflict).toBe(answer.port_conflict);
  });

  it.each(["start", "stop"] as const)("POSTs a %s", async action => {
    const { client, requests } = fakeServer({ message: `Service ocr ${action}ed successfully` });
    const result = await endpoints.runServiceAction(client, "ocr", action);
    expect(defined(requests[0])).toMatchObject({ url: `${API}/services/ocr/${action}/`, method: "POST" });
    expect(result.message).toContain("ocr");
  });
});

/*
 * The readiness probe behind the web's "LibrePhotos is updating" screen (#2310). Today's server
 * answers 200 or 503 `{status: "error", checks}`; the startup placeholder (backend part of #2310)
 * answers 503 with a StartupStatus body while the database updates.
 */
describe("fetchBackendReadiness", () => {
  it("GETs /healthz/ready/ and is ready on a 200", async () => {
    const { client, requests } = fakeServer({
      status: "ok",
      checks: { postgresql: { status: "ok" }, queue: { status: "ok" } },
    });
    expect(await endpoints.fetchBackendReadiness(client)).toEqual({ state: "ready" });
    expect(defined(requests[0]).url).toBe(`${API}/healthz/ready/`);
  });

  it.each(["starting", "updating"] as const)("names the placeholder's %s phase", async status => {
    const { client } = fakeServer({ status, version: "1.4.0" }, 503);
    expect(await endpoints.fetchBackendReadiness(client)).toEqual({
      state: status,
      reasonCode: null,
      version: "1.4.0",
    });
  });

  it("passes a failed update's reason code on", async () => {
    const { client } = fakeServer({ status: "failed", reason_code: "E001" }, 503);
    expect(await endpoints.fetchBackendReadiness(client)).toEqual({
      state: "failed",
      reasonCode: "E001",
      version: null,
    });
  });

  it("reads a failure without a reason code", async () => {
    const { client } = fakeServer({ status: "failed" }, 503);
    expect(await endpoints.fetchBackendReadiness(client)).toMatchObject({
      state: "failed",
      reasonCode: null,
    });
  });

  it.each([
    ["the running server's own 503 (database down)", { status: "error", checks: {} }, 503],
    ["a proxy's 502", { detail: "Bad Gateway" }, 502],
    ["a proxy's 504", { detail: "Gateway Timeout" }, 504],
  ])("is unreachable on %s", async (_name, body, status) => {
    const { client } = fakeServer(body, status);
    expect(await endpoints.fetchBackendReadiness(client)).toEqual({
      state: "unreachable",
      reasonCode: null,
      version: null,
    });
  });

  it("is unreachable when nothing answers", async () => {
    const client = createApiClient({
      baseUrl: "https://demo.example.com",
      tokens: {
        getAccessToken: () => null,
        getRefreshToken: () => null,
        setAccessToken: () => {},
        clearTokens: () => {},
      },
      fetch: () => Promise.reject(new TypeError("Failed to fetch")),
    });
    expect(await endpoints.fetchBackendReadiness(client)).toMatchObject({
      state: "unreachable",
    });
  });

  // Something answers for the server, so the app's own error handling takes over.
  it.each([404, 500])("is ready on a %i", async status => {
    const { client } = fakeServer({ errors: [] }, status);
    expect(await endpoints.fetchBackendReadiness(client)).toEqual({ state: "ready" });
  });
});

describe("the desktop program", () => {
  const onWindows = {
    available: true,
    platform: "windows",
    opens_with: "desktop_icon",
    starts_with_computer: false,
    ask_to_start_with_computer: true,
  };

  it("asks whether this is the desktop program on this computer", async () => {
    const { client, requests } = fakeServer(onWindows);
    expect(await endpoints.fetchDesktopApp(client)).toEqual(onWindows);
    expect(defined(requests[0]).url).toBe(`${API}/desktop-app/`);
  });

  it("reads an installation that is not the desktop program", async () => {
    const nothing = {
      available: false,
      platform: null,
      opens_with: null,
      starts_with_computer: null,
      ask_to_start_with_computer: false,
    };
    expect(await endpoints.fetchDesktopApp(fakeServer(nothing).client)).toEqual(nothing);
  });

  it.each([false, true])("quits it (force: %s)", async force => {
    const { client, requests } = fakeServer(onWindows, 202);
    expect(await endpoints.quitDesktopApp(client, force)).toEqual(onWindows);
    const request = defined(requests[0]);
    expect(request.url).toBe(`${API}/desktop-app/quit/`);
    expect(request.method).toBe("POST");
    expect(request.body).toEqual({ force });
  });

  it.each([true, false, null])("answers whether it starts with the computer (%s)", async on => {
    const { client, requests } = fakeServer(onWindows);
    expect(await endpoints.startWithComputer(client, on)).toEqual(onWindows);
    const request = defined(requests[0]);
    expect(request.url).toBe(`${API}/desktop-app/start-with-computer/`);
    expect(request.method).toBe("POST");
    expect(request.body).toEqual({ on });
  });

  it.each([
    [true, 200],
    [false, 202],
  ])("shows a photo in its folder (shown: %s)", async (shown, status) => {
    const { client, requests } = fakeServer({ shown }, status);
    expect(await endpoints.showInFolder(client, "a1")).toEqual({ shown });
    const request = defined(requests[0]);
    expect(request.url).toBe(`${API}/photos/a1/show-in-folder/`);
    expect(request.method).toBe("POST");
  });
});

describe("parallel workers (#3073)", () => {
  const parallelWorkers = {
    capacity: {
      cores: 4,
      cpu_source: "cgroup v2",
      ram_total_mb: 2048,
      ram_available_mb: 1500,
      ram_source: "cgroup v2",
    },
    intention: "balanced",
    override: null,
    plans: [
      {
        intention: "balanced",
        workers: 1,
        heavy_workers: 1,
        budget_mb: 900,
        needed_mb: 2100,
        limited_by: "memory",
        fits: false,
        web_mb: 300,
        sidecars_mb: 1120,
        face_replicas: 1,
        face_replica_mb: 250,
        face_vram_mb: 0,
        face_device: "cpu",
        face_limited_by: "lanes",
        vram_budget_mb: null,
      },
    ],
    workers: [],
    face_override: null,
    face_services: { running: 1, live: 1, device: "cpu", rss_mb: [180], gpu_total_mb: null, gpu_free_mb: null },
  };

  it("reads what was detected and sets the intention", async () => {
    const { client, requests } = fakeServer({
      ...parallelWorkers,
      intention: "fast",
    });
    const status = await endpoints.fetchParallelWorkers(client);
    expect(defined(requests[0])).toMatchObject({
      url: `${API}/parallel-workers/`,
      method: "GET",
    });
    expect(defined(status.plans[0]).fits).toBe(false);
    await endpoints.setWorkerIntention(client, "fast");
    expect(defined(requests[1])).toMatchObject({
      url: `${API}/parallel-workers/`,
      method: "PATCH",
      body: { intention: "fast" },
    });
  });
});
