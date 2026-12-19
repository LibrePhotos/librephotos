import { ApiError } from "@librephotos/api-client";
import type { ParseKeys } from "i18next";

export function musicErrorText(error: unknown): ParseKeys {
  const code = error instanceof ApiError ? error.serverCode : null;
  if (code === "not_audio") return "movieEditor.notAudio";
  if (code === "convert_timeout") return "movieEditor.musicTooSlow";
  return "movieEditor.musicFailed";
}
