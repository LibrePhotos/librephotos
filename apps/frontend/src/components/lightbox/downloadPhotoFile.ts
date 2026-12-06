import { FilesNotFoundError, savePhotoFile, type PhotoFile } from "../../api_client/media/savePhotoFile";
import { notification } from "../../service/notifications";

export function downloadPhotoFile(file: PhotoFile): void {
  savePhotoFile(file).catch((error: unknown) => {
    if (error instanceof FilesNotFoundError) notification.downloadNotFound(1);
    else notification.downloadFailed();
  });
}
