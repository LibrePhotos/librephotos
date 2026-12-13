import type { FileKind } from "../ipc";

export type MetadataTarget = "sidecar" | "file" | "app";

export const targetFor = (kind: FileKind, target: MetadataTarget): MetadataTarget =>
  kind === "video" && target === "file" ? "sidecar" : target;

export const videosBeside = (files: readonly { kind: FileKind }[], target: MetadataTarget): number =>
  target === "file" ? files.filter(f => f.kind === "video").length : 0;
