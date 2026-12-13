import { describe, expect, it } from "vitest";
import { formatVideoCodec } from "./format";

describe("formatVideoCodec", () => {
  it("names codecs as the web app does, and others by their own name", () => {
    expect(formatVideoCodec("h264")).toBe("H.264");
    expect(formatVideoCodec(" HEVC ")).toBe("HEVC");
    expect(formatVideoCodec("vp9")).toBe("VP9");
    expect(formatVideoCodec("constructor")).toBe("CONSTRUCTOR");
  });

  it("gives nothing for a video without a known codec", () => {
    expect([null, undefined, "", "  "].map(formatVideoCodec)).toEqual([null, null, null, null]);
  });
});
