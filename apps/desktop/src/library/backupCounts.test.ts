import type { LocalBackupCounts } from "@librephotos/local-db";
import { describe, expect, it } from "vitest";
import { onlyHere, remoteCounts, type RemoteCounts } from "./backupCounts";

const counts = (c: Partial<LocalBackupCounts>): LocalBackupCounts => ({
  total: 0,
  hashed: 0,
  onServer: 0,
  pending: 0,
  checking: 0,
  uploading: 0,
  failed: 0,
  pendingBytes: 0,
  ...c,
});

const shownSum = (c: RemoteCounts) => c.present + onlyHere(c) + c.unknown + c.unchecked;

describe("the backup card's counts", () => {
  it("add up to the library while backup is off and nothing was asked", () => {
    const c = remoteCounts(counts({ total: 211, hashed: 211, onServer: 1 }), 0);
    expect(c).toMatchObject({ present: 1, absent: 0, unknown: 0, unchecked: 210, wanted: 0 });
    expect(shownSum(c)).toBe(211);
  });

  it("count files still being hashed or asked about as checking", () => {
    const c = remoteCounts(counts({ total: 10, hashed: 7, onServer: 2, pending: 2, checking: 1, uploading: 1, failed: 1 }), 0);
    expect(c).toMatchObject({ present: 2, unknown: 4, unchecked: 0, wanted: 5 });
    expect(onlyHere(c)).toBe(4);
    expect(shownSum(c)).toBe(10);
  });

  it("never count below zero", () => {
    expect(remoteCounts(counts({ total: 1, hashed: 1, onServer: 1, pending: 1 }), 0).unchecked).toBe(0);
  });
});
