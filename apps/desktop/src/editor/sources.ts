import { inPhotoLane } from "../edits/photoLane";
import { editSource, giveUpEditSources } from "../ipc";

let closings = 0;

export async function fetchEditSource(path: string): Promise<ArrayBuffer> {
  const before = closings;
  await inPhotoLane(path, () => Promise.resolve());
  if (before !== closings) throw new DOMException("aborted", "AbortError");
  return editSource(path);
}

export function leaveEditSources(): void {
  closings++;
  giveUpEditSources();
}
