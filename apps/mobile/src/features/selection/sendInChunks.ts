import { chunked } from "@/mutations/chunks";

export const ONLINE_CHUNK = 5000;

export type ChunkedOutcome = { sent: number; changed: number; failed: number };

export async function sendInChunks(
  values: readonly string[],
  send: (part: string[]) => Promise<number>,
  size: number = ONLINE_CHUNK
): Promise<ChunkedOutcome> {
  let sent = 0;
  let changed = 0;
  for (const part of chunked(values, size)) {
    if (part.length === 0) continue;
    try {
      changed += await send(part);
    } catch {
      return { sent, changed, failed: values.length - sent };
    }
    sent += part.length;
  }
  return { sent, changed, failed: 0 };
}
