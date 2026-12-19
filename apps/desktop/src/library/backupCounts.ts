import type { LocalBackupCounts } from "@librephotos/local-db";

export type RemoteCounts = {
  total: number;
  unknown: number;
  unchecked: number;
  present: number;
  absent: number;
  uploading: number;
  failed: number;
  refused: number;
  wanted: number;
  pendingBytes: number;
};

export const EMPTY_COUNTS: RemoteCounts = {
  total: 0,
  unknown: 0,
  unchecked: 0,
  present: 0,
  absent: 0,
  uploading: 0,
  failed: 0,
  refused: 0,
  wanted: 0,
  pendingBytes: 0,
};

export function remoteCounts(c: LocalBackupCounts, refused: number): RemoteCounts {
  const unknown = c.checking + (c.total - c.hashed);
  const known = c.onServer + c.pending + c.uploading + c.failed + unknown;
  return {
    total: c.total,
    present: c.onServer,
    absent: c.pending,
    uploading: c.uploading,
    failed: c.failed,
    refused,
    unknown,
    unchecked: Math.max(0, c.total - known),
    wanted: c.pending + c.checking + c.uploading + c.failed,
    pendingBytes: c.pendingBytes,
  };
}

export const onlyHere = (c: RemoteCounts): number => c.absent + c.uploading + c.failed;
