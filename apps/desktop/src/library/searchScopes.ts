export type ScopeCounts = { all: number | undefined; local: number; remote: number | undefined };

export function scopeCounts(local: number, serverOnly: number, serverBusy: boolean): ScopeCounts {
  if (serverBusy) return { all: undefined, local, remote: undefined };
  return { all: local + serverOnly, local, remote: serverOnly };
}
