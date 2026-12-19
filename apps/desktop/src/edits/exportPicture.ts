import { exportEdited, type FileEntry } from "../ipc";
import { currentEditable, inPhotoLane } from "./photoEdits";
import { savedPicture } from "./pictureEdits";

export async function exportPicture(photo: FileEntry): Promise<string> {
  const { path } = photo;
  const { file, recipe, shown } = await inPhotoLane(path, async () => ({
    ...(await savedPicture(path)),
    shown: (await currentEditable(photo)).value,
  }));
  const { rating, caption, keywords, takenAt, location } = shown;
  return exportEdited(path, { modifiedMs: file.modifiedAt, size: file.sizeBytes }, recipe, {
    rating,
    caption,
    keywords,
    location,
    ...(takenAt === null ? {} : { takenAt }),
  });
}
