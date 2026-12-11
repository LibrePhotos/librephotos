import { saveServerOriginal } from "../ipc";
import type { ServerEntry } from "./source";

export async function downloadOriginal(file: ServerEntry, name: string): Promise<boolean> {
  const { server, userId, imageHash } = file.server;
  return (await saveServerOriginal({ server, userId, imageHash, name })) !== null;
}
