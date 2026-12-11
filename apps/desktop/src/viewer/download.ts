import { saveServerOriginal } from "../ipc";
import { pickSavePath } from "../platform";
import type { ServerEntry } from "./source";

export async function downloadOriginal(file: ServerEntry, name: string): Promise<string | null> {
  const path = await pickSavePath(name);
  if (!path) return null;
  const { server, userId, imageHash } = file.server;
  await saveServerOriginal({ server, userId, imageHash, path });
  return path;
}
