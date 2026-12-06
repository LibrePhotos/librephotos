import type { FileSystemDownloadResult } from "expo-file-system/legacy";

export function contentType(result: Pick<FileSystemDownloadResult, "headers" | "mimeType">): string | null {
  if (result.mimeType) return result.mimeType;
  const key = Object.keys(result.headers).find((k) => k.toLowerCase() === "content-type");
  return key ? (result.headers[key] ?? null) : null;
}

export function isMedia(type: string | null): boolean {
  return type !== null && /^(image|video)\//i.test(type.trim());
}
