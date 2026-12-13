import type { FileKind } from "../ipc";

export type MetadataTarget = "sidecar" | "file" | "app";

export const targetFor = (kind: FileKind, target: MetadataTarget): MetadataTarget =>
  kind === "video" && target === "file" ? "sidecar" : target;
