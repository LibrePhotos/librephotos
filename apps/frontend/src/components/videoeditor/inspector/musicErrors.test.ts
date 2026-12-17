import { ApiError } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { musicErrorText } from "./musicErrors";

const refused = (code: string) =>
  new ApiError(400, "/api/movies/m/music/", "Bad Request", { errors: [{ code, message: code }] });

describe("music upload errors", () => {
  it("names a file without sound and a track that converts too slowly", () => {
    expect(musicErrorText(refused("not_audio"))).toBe("movieEditor.notAudio");
    expect(musicErrorText(refused("convert_timeout"))).toBe("movieEditor.musicTooSlow");
  });

  it("falls back to a plain failure", () => {
    expect(musicErrorText(refused("other"))).toBe("movieEditor.musicFailed");
    expect(musicErrorText(new Error("offline"))).toBe("movieEditor.musicFailed");
  });
});
