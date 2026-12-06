/**
 * A video that will not play is almost never a broken video (issue #714).
 *
 * Originals are handed to the web server to read straight off disk, and that
 * process runs as a far less privileged user than the scanner -- so the file
 * the grid happily thumbnailed can be one the player cannot fetch at all. The
 * player used to describe every one of those failures as "missing, unsupported,
 * or unavailable", which is three guesses and no diagnosis.
 *
 * A `<video>` element exposes no HTTP status, so the cause is recovered by
 * re-requesting the same URL with HEAD. These tests pin the mapping from status
 * to cause, and the two rules that make the message trustworthy: the format is
 * only ever blamed when the bytes actually arrived, and the filesystem detail is
 * shown to administrators alone.
 */
import { MantineProvider } from "@mantine/core";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { createLightboxCommands, LightboxCommandsContext } from "./lightboxCommands";
import { classifyVideoFailure, factToText, formatSeekDistance } from "./videoFailure";
import { VideoPlayer } from "./VideoPlayer";

/** The lightbox the player is in; its seek commands are what the shortcuts send. */
const lightbox = createLightboxCommands();

function seek(seconds: number) {
  lightbox.emit("seek", seconds);
}

/** The decoded access token the player reads is_admin from; null once signed out. */
type AccessTokenStub = { access: { user_id: string; name: string; is_admin: boolean } | null };

const accessToken: { current: AccessTokenStub } = {
  current: { access: { user_id: "1", name: "dotan", is_admin: false } },
};
const diagnostics: { current: unknown } = { current: undefined };
const diagnosticsEnabled = vi.fn<(mediaHash: string | undefined, enabled: boolean) => void>();

vi.mock("../../api_client/auth/hooks", () => ({
  useAccessToken: () => ({ data: accessToken.current }),
}));

const copied = vi.fn<(text: string) => void>();

// Mocked bare, without importOriginal: util.ts pulls in ../api_client/dir-tree,
// which does not exist in the tree, so loading the real module here fails.
vi.mock("../../util/util", () => ({
  copyText: async (text: string) => {
    copied(text);
    return true;
  },
}));

vi.mock("../../api_client/media", () => ({
  useMediaDiagnosticsQuery: (mediaHash: string | undefined, enabled: boolean) => {
    diagnosticsEnabled(mediaHash, enabled);
    return { data: enabled ? diagnostics.current : undefined };
  },
}));

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: query.includes("min-width"),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
  // jsdom never loads media, so playback control is not what is under test here.
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.HTMLMediaElement.prototype.pause = () => {};
});

/** Answer the HEAD probe with a given status and optional marker header. */
function stubProbe(status: number, mediaError?: string) {
  const fetchMock = vi.fn(() =>
    Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (name: string) => (name === "X-Media-Error" ? (mediaError ?? null) : null) },
    })
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function renderPlayer(
  props: { url?: string; fallbackUrl?: string; convertible?: boolean; height?: string; maxHeight?: string } = {}
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider>
        <LightboxCommandsContext.Provider value={lightbox}>
          <VideoPlayer
            url={props.url ?? "/media/photos/abc.mp4"}
            fallbackUrl={props.fallbackUrl}
            convertible={props.convertible}
            height={props.height ?? "80vh"}
            maxHeight={props.maxHeight}
            controls
            playing={false}
            mediaHash="abc"
          />
        </LightboxCommandsContext.Provider>
      </MantineProvider>
    );
  });
  const fail = async () => {
    await act(async () => {
      defined(container.querySelector("video")).dispatchEvent(new Event("error"));
    });
    // Let the probe's promise chain settle before anything is asserted.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  };
  const unmount = async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  };
  return { container, fail, unmount };
}

// Shared by every describe below: a test that leaves the viewer as an admin
// would otherwise change what the next one is even asserting about.
beforeEach(() => {
  accessToken.current = { access: { user_id: "1", name: "dotan", is_admin: false } };
  diagnostics.current = undefined;
  diagnosticsEnabled.mockClear();
  copied.mockClear();
});

/**
 * Give the element a seekable window and a settable playhead. jsdom loads no
 * media, so a bare `<video>` reports an empty `seekable` and its `currentTime`
 * goes nowhere -- which is also, usefully, exactly what a chunked transcode
 * looks like to the browser.
 */
function stubPlayhead(video: HTMLVideoElement, ranges: [number, number][], startAt = 0) {
  let time = startAt;
  Object.defineProperty(video, "currentTime", {
    configurable: true,
    get: () => time,
    set: (value: number) => {
      time = value;
    },
  });
  Object.defineProperty(video, "seekable", {
    configurable: true,
    get: () => ({
      length: ranges.length,
      start: (index: number) => defined(ranges[index])[0],
      end: (index: number) => defined(ranges[index])[1],
    }),
  });
  return () => time;
}

describe("VideoPlayer seeking", () => {
  it("moves the playhead by the requested amount and says how far", async () => {
    const { container, unmount } = await renderPlayer();
    const at = stubPlayhead(defined(container.querySelector("video")), [[0, 120]], 30);

    await act(async () => {
      seek(10);
    });

    expect(at()).toBe(40);
    expect(container.textContent).toContain("+10s");

    await act(async () => {
      seek(-10);
    });

    expect(at()).toBe(30);
    expect(container.textContent).toContain("-10s");
    await unmount();
  });

  it("takes the long jump too, and says so in minutes", async () => {
    const { container, unmount } = await renderPlayer();
    const at = stubPlayhead(defined(container.querySelector("video")), [[0, 600]], 120);

    await act(async () => {
      seek(60);
    });

    expect(at()).toBe(180);
    expect(container.textContent).toContain("+1m");
    await unmount();
  });

  it("stops at the ends of the seekable window instead of running past them", async () => {
    const { container, unmount } = await renderPlayer();
    const at = stubPlayhead(defined(container.querySelector("video")), [[0, 12]], 4);

    await act(async () => {
      seek(-10);
    });
    expect(at()).toBe(0);

    await act(async () => {
      seek(10);
    });
    expect(at()).toBe(10);

    await act(async () => {
      seek(10);
    });
    expect(at()).toBe(12);
    await unmount();
  });

  it("says seeking is unavailable rather than pretending a chunked stream moved", async () => {
    // The transcoding path streams with no length and no Accept-Ranges, so the
    // browser offers no seekable window at all. A shortcut that quietly did
    // nothing here is the failure this feature exists to avoid.
    const { container, unmount } = await renderPlayer();
    const at = stubPlayhead(defined(container.querySelector("video")), [], 5);

    await act(async () => {
      seek(10);
    });

    expect(at()).toBe(5);
    expect(container.textContent).toContain("lightbox.video.seekunavailable");
    await unmount();
  });

  it("ignores a request carrying no distance", async () => {
    const { container, unmount } = await renderPlayer();
    const at = stubPlayhead(defined(container.querySelector("video")), [[0, 120]], 30);

    await act(async () => {
      seek(0);
    });

    expect(at()).toBe(30);
    expect(container.textContent).not.toContain("+10s");
    expect(container.textContent).not.toContain("lightbox.video.seekunavailable");
    await unmount();
  });

  it("stops listening once the player is gone", async () => {
    const { container, unmount } = await renderPlayer();
    const at = stubPlayhead(defined(container.querySelector("video")), [[0, 120]], 30);
    await unmount();

    await act(async () => {
      seek(10);
    });

    expect(at()).toBe(30);
  });
});

describe("formatSeekDistance", () => {
  it("counts seconds below a minute", () => {
    expect(formatSeekDistance(10)).toBe("+10s");
    expect(formatSeekDistance(-10)).toBe("-10s");
  });

  it("counts whole minutes above one, which is what the long jump moves", () => {
    expect(formatSeekDistance(60)).toBe("+1m");
    expect(formatSeekDistance(-120)).toBe("-2m");
  });

  it("keeps seconds when they are not a whole number of minutes", () => {
    expect(formatSeekDistance(90)).toBe("+90s");
  });
});

describe("classifyVideoFailure", () => {
  it("blames the format only when the file actually arrived", () => {
    expect(classifyVideoFailure(200, null)).toBe("format");
    expect(classifyVideoFailure(206, null)).toBe("format");
  });

  it("reads an unmarked 403 as the web server being unable to read the file", () => {
    expect(classifyVideoFailure(403, null)).toBe("permission");
  });

  it("reads a marked 403 as an authentication problem instead", () => {
    // Both refusals are a bare 403 with an HTML body; only the marker separates
    // "sign in again" from "fix the library permissions".
    expect(classifyVideoFailure(403, "authentication")).toBe("session");
    expect(classifyVideoFailure(401, null)).toBe("session");
  });

  it("distinguishes a genuinely absent file", () => {
    expect(classifyVideoFailure(404, null)).toBe("missing");
    expect(classifyVideoFailure(404, "drive_not_connected")).toBe("driveaway");
    expect(classifyVideoFailure(404, "another_drive")).toBe("anotherdrive");
  });

  it("treats anything else as a server failure", () => {
    expect(classifyVideoFailure(500, null)).toBe("server");
    expect(classifyVideoFailure(502, null)).toBe("server");
  });
});

describe("VideoPlayer error reporting", () => {
  it("probes with HEAD so a playable file is not downloaded twice", async () => {
    const fetchMock = stubProbe(200);
    const { fail, unmount } = await renderPlayer();

    await fail();

    expect(fetchMock).toHaveBeenCalledWith("/media/photos/abc.mp4", {
      method: "HEAD",
      credentials: "include",
    });
    await unmount();
  });

  it("tells a regular user it is a server-side permissions problem", async () => {
    stubProbe(403);
    const { container, fail, unmount } = await renderPlayer();

    await fail();

    expect(container.textContent).toContain("lightbox.videoerror.permissiontitle");
    expect(container.textContent).toContain("lightbox.videoerror.permissionuser");
    await unmount();
  });

  it("never asks for filesystem detail on behalf of a regular user", async () => {
    stubProbe(403);
    const { fail, unmount } = await renderPlayer();

    await fail();

    expect(diagnosticsEnabled).not.toHaveBeenCalledWith("abc", true);
    await unmount();
  });

  it("gives an administrator the offending path and a remedy", async () => {
    accessToken.current = { access: { user_id: "1", name: "dotan", is_admin: true } };
    diagnostics.current = {
      path: "/data/SomeUser/Videos/clip.mp4",
      cause: "mode_bits",
      blocking: { path: "/data/SomeUser", kind: "directory", mode: "0750", uid: 1000, gid: 1000 },
      webserver: { uid: 101, gid: 101 },
      mount: { point: "/data", type: "ext4", read_only: false, permissions_from_mount: false, network: false },
      remedies: ["mount_deeper", "chmod"],
    };
    stubProbe(403);
    const { container, fail, unmount } = await renderPlayer();

    await fail();

    expect(diagnosticsEnabled).toHaveBeenCalledWith("abc", true);
    expect(container.textContent).toContain("lightbox.videoerror.permissionadmin");
    expect(container.textContent).toContain("/data/SomeUser");
    expect(container.textContent).toContain("lightbox.videoerror.remedymountdeeper");
    expect(container.textContent).toContain("lightbox.videoerror.remedychmod");
    await unmount();
  });

  it("does not offer chmod when the filesystem would ignore it", async () => {
    accessToken.current = { access: { user_id: "1", name: "dotan", is_admin: true } };
    diagnostics.current = {
      path: "/data/nas/clip.mp4",
      cause: "mode_bits",
      blocking: { path: "/data/nas/clip.mp4", kind: "file", mode: "0640", uid: 1000, gid: 1000 },
      webserver: { uid: 101, gid: 101 },
      mount: { point: "/data/nas", type: "cifs", read_only: false, permissions_from_mount: true, network: true },
      remedies: ["mount_options", "network_fs"],
    };
    stubProbe(403);
    const { container, fail, unmount } = await renderPlayer();

    await fail();

    expect(container.textContent).toContain("lightbox.videoerror.remedymountoptions");
    expect(container.textContent).not.toContain("lightbox.videoerror.remedychmod");
    await unmount();
  });

  it("says the file is gone rather than blaming the format", async () => {
    stubProbe(404);
    const { container, fail, unmount } = await renderPlayer();

    await fail();

    expect(container.textContent).toContain("lightbox.videoerror.missingtitle");
    await unmount();
  });

  it.each([
    ["drive_not_connected", "driveaway"],
    ["another_drive", "anotherdrive"],
  ])("asks for the drive instead of calling the file gone (%s)", async (code, kind) => {
    stubProbe(404, code);
    const { container, fail, unmount } = await renderPlayer();

    await fail();

    expect(container.textContent).toContain(`lightbox.videoerror.${kind}title`);
    expect(container.textContent).not.toContain("lightbox.videoerror.missing");
    await unmount();
  });

  it("blames the codec only when the server delivered the file", async () => {
    stubProbe(200);
    const { container, fail, unmount } = await renderPlayer();

    await fail();

    expect(container.textContent).toContain("lightbox.videoerror.formattitle");
    await unmount();
  });

  it("falls back to the old wording when the probe itself cannot run", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("offline")))
    );
    const { container, fail, unmount } = await renderPlayer();

    await fail();

    expect(container.textContent).toContain("lightbox.videoerror.unknowntitle");
    await unmount();
  });
});

describe("VideoPlayer conversion fallback", () => {
  const original = "/media/photos/abc.mp4";
  const converted = "/media/photos/abc.mp4?transcode=1";

  it("switches to the converted copy when the browser refuses a file that arrived", async () => {
    stubProbe(200);
    const { container, fail, unmount } = await renderPlayer({ fallbackUrl: converted });

    await fail();

    expect(defined(container.querySelector("video")).getAttribute("src")).toBe(converted);
    expect(container.textContent).not.toContain("lightbox.videoerror.formattitle");
    await unmount();
  });

  it("says the conversion failed too, instead of advising one, when it does", async () => {
    const fetchMock = stubProbe(200);
    const { container, fail, unmount } = await renderPlayer({ fallbackUrl: converted });

    await fail();
    await fail();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(1, original, expect.anything());
    expect(fetchMock).toHaveBeenNthCalledWith(2, converted, expect.anything());
    expect(container.textContent).toContain("lightbox.videoerror.formattitle");
    expect(container.textContent).toContain("lightbox.videoerror.formatconverted");
    await unmount();
  });

  it("does not convert its way around a file that never arrived", async () => {
    const fetchMock = stubProbe(404);
    const { container, fail, unmount } = await renderPlayer({ fallbackUrl: converted });

    await fail();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(original, expect.anything());
    expect(container.textContent).toContain("lightbox.videoerror.missingtitle");
    await unmount();
  });

  it("keeps the old advice where there is nothing to fall back to", async () => {
    stubProbe(200);
    const { container, fail, unmount } = await renderPlayer();

    await fail();

    expect(container.textContent).toContain("lightbox.videoerror.formatconvert");
    expect(container.textContent).not.toContain("lightbox.videoerror.formatconverted");
    await unmount();
  });

  it("does not advise a conversion for a video that was asked for converted", async () => {
    stubProbe(200);
    const { container, fail, unmount } = await renderPlayer({ url: converted });

    await fail();

    expect(container.textContent).toContain("lightbox.videoerror.formatconverted");
    await unmount();
  });

  it("shows no error panel while it is still finding out whether to convert", async () => {
    // A red "Video Unavailable" box used to flash up for the length of the
    // probe, for a video that then played fine from the conversion.
    let release: (value: unknown) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise(resolve => {
            release = resolve;
          })
      )
    );
    const { container, unmount } = await renderPlayer({ fallbackUrl: converted });
    await act(async () => {
      defined(container.querySelector("video")).dispatchEvent(new Event("error"));
    });

    expect(container.querySelector(".mantine-Alert-root")).toBeNull();
    expect(container.textContent).not.toContain("lightbox.videoerror.unknowntitle");

    await act(async () => {
      release({ ok: true, status: 200, headers: { get: () => null } });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(defined(container.querySelector("video")).getAttribute("src")).toBe(converted);
    expect(container.querySelector(".mantine-Alert-root")).toBeNull();
    await unmount();
  });

  it("still reports a file that is gone when a conversion was in reserve", async () => {
    stubProbe(404);
    const { container, fail, unmount } = await renderPlayer({ fallbackUrl: converted });

    await fail();

    expect(container.textContent).toContain("lightbox.videoerror.missingtitle");
    await unmount();
  });

  it("says why it waits while a conversion is starting", async () => {
    const { container, unmount } = await renderPlayer({ url: converted });

    expect(container.textContent).toContain("lightbox.video.converting");
    await unmount();
  });

  it("does not claim a conversion for an original that is loading", async () => {
    const { container, unmount } = await renderPlayer();

    expect(container.textContent).not.toContain("lightbox.video.converting");
    await unmount();
  });

  it("offers no conversion advice for a clip nothing converts", async () => {
    // A motion photo's clip is always served as it is.
    stubProbe(200);
    const { container, fail, unmount } = await renderPlayer({ convertible: false });

    await fail();

    expect(container.textContent).toContain("lightbox.videoerror.formatnoconversion");
    expect(container.textContent).not.toContain("lightbox.videoerror.formatconverted");
    await unmount();
  });

  it("does not blame a conversion that never ran for a visitor without an account", async () => {
    // The server ignores ?transcode=1 for anonymous requests and sends the original.
    accessToken.current = { access: null };
    stubProbe(200);
    const { container, fail, unmount } = await renderPlayer({ url: converted });

    await fail();

    expect(container.textContent).toContain("lightbox.videoerror.formatnoconversion");
    expect(container.textContent).not.toContain("lightbox.videoerror.formatconverted");
    await unmount();
  });

  it("names the converted stream in the copied report when that is what failed", async () => {
    stubProbe(200);
    const { container, fail, unmount } = await renderPlayer({ fallbackUrl: converted });
    await fail();
    await fail();

    await act(async () => {
      defined(container.querySelector<HTMLButtonElement>('[aria-label="lightbox.videoerror.copy"]')).click();
    });

    // Whole lines: the converted URL starts with the original one.
    const lines = defined(copied.mock.calls[0])[0].split("\n");
    expect(lines).toContain(converted);
    expect(lines).not.toContain(original);
    await unmount();
  });
});

describe("VideoPlayer error panel", () => {
  it("keeps the message white on its dark box in either colour scheme", async () => {
    // The light scheme colours an Alert's message black, which on the 75%
    // black box made the explanation unreadable.
    stubProbe(404);
    const { container, fail, unmount } = await renderPlayer();

    await fail();

    const message = defined(container.querySelector<HTMLElement>(".mantine-Alert-message"));
    expect(message.style.color).toBe("var(--mantine-color-white)");
    await unmount();
  });
});

describe("factToText", () => {
  it("keeps the path and the mode on one pasteable line", () => {
    expect(
      factToText({ label: "Cannot enter:", code: "/data/SomeUser", suffix: "mode 0750, owned by 1000:1000" })
    ).toBe("Cannot enter: /data/SomeUser - mode 0750, owned by 1000:1000");
  });

  it("omits the parts that are not there", () => {
    expect(factToText({ label: "Reads files as 101:101." })).toBe("Reads files as 101:101.");
  });
});

describe("VideoPlayer copy button", () => {
  const adminDiagnostics = {
    path: "/data/SomeUser/Videos/clip.mp4",
    cause: "mode_bits",
    blocking: { path: "/data/SomeUser", kind: "directory", mode: "0750", uid: 1000, gid: 1000 },
    webserver: { uid: 101, gid: 101 },
    mount: { point: "/data", type: "ext4", read_only: false, permissions_from_mount: false, network: false },
    remedies: ["mount_deeper", "chmod"],
  };

  it("copies a report carrying every fact the panel shows", async () => {
    accessToken.current = { access: { user_id: "1", name: "dotan", is_admin: true } };
    diagnostics.current = adminDiagnostics;
    stubProbe(403);
    const { container, fail, unmount } = await renderPlayer();
    await fail();

    await act(async () => {
      defined(container.querySelector<HTMLButtonElement>('[aria-label="lightbox.videoerror.copy"]')).click();
    });

    expect(copied).toHaveBeenCalledTimes(1);
    const report = defined(copied.mock.calls[0])[0];
    // The offending path and the remedy are the whole reason to copy this.
    expect(report).toContain("/data/SomeUser");
    expect(report).toContain("lightbox.videoerror.remedychmod");
    // The mode digits arrive through interpolation, which is inert without an
    // i18next instance -- factToText covers that half directly.
    expect(report).toContain("lightbox.videoerror.modeandowner");
    // The failing URL makes the report usable in a bug report.
    expect(report).toContain("/media/photos/abc.mp4");
    await unmount();
  });

  it("copies exactly the lines that were rendered, so the two cannot drift", async () => {
    accessToken.current = { access: { user_id: "1", name: "dotan", is_admin: true } };
    diagnostics.current = adminDiagnostics;
    stubProbe(403);
    const { container, fail, unmount } = await renderPlayer();
    await fail();

    await act(async () => {
      defined(container.querySelector<HTMLButtonElement>('[aria-label="lightbox.videoerror.copy"]')).click();
    });

    const report = defined(copied.mock.calls[0])[0];
    const facts = [
      factToText({
        label: "lightbox.videoerror.blockeddirectory",
        code: "/data/SomeUser",
        suffix: "lightbox.videoerror.modeandowner",
      }),
      "lightbox.videoerror.webserverids",
      "lightbox.videoerror.filesystem",
      "lightbox.videoerror.remedymountdeeper",
      "lightbox.videoerror.remedychmod",
    ];
    facts.forEach(line => expect(report).toContain(line));
    await unmount();
  });

  it("offers the button to a regular user too, so they can pass the message on", async () => {
    stubProbe(403);
    const { container, fail, unmount } = await renderPlayer();
    await fail();

    await act(async () => {
      defined(container.querySelector<HTMLButtonElement>('[aria-label="lightbox.videoerror.copy"]')).click();
    });

    const report = defined(copied.mock.calls[0])[0];
    expect(report).toContain("lightbox.videoerror.permissionuser");
    // A regular user never receives filesystem detail, so none can leak here.
    expect(report).not.toContain("/data/");
    await unmount();
  });

  it("hides the button while the probe is still deciding what to say", async () => {
    let release: (value: unknown) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise(resolve => {
            release = resolve;
          })
      )
    );
    const { container, unmount } = await renderPlayer();
    await act(async () => {
      defined(container.querySelector("video")).dispatchEvent(new Event("error"));
    });

    expect(container.querySelector('[aria-label="lightbox.videoerror.copy"]')).toBeNull();

    await act(async () => {
      release({ ok: false, status: 404, headers: { get: () => null } });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.querySelector('[aria-label="lightbox.videoerror.copy"]')).not.toBeNull();
    await unmount();
  });
});

describe("VideoPlayer size", () => {
  it("fills a fixed box", async () => {
    const { container, unmount } = await renderPlayer();
    const video = defined(container.querySelector("video"));

    expect(video.style.width).toBe("100%");
    expect(video.style.height).toBe("80vh");
    expect(video.style.maxHeight).toBe("");
    await unmount();
  });

  it("takes the video's own shape up to a cap when there is no box", async () => {
    const { container, unmount } = await renderPlayer({ height: "auto", maxHeight: "70vh" });
    const video = defined(container.querySelector("video"));

    // As wide as the picture, so a portrait clip's control bar is not page-wide.
    expect(video.style.width).toBe("auto");
    expect(video.style.height).toBe("auto");
    expect(video.style.maxHeight).toBe("70vh");
    await unmount();
  });
});
