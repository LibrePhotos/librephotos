import { ApiError } from "../apiError";
import { saveLargeMediaFile, saveMediaFile } from "./saveMedia";

export type PhotoFile = Readonly<{ url: string; name: string; video: boolean }>;

export class FilesNotFoundError extends Error {
  override name = "FilesNotFoundError";
}

export async function savePhotoFile({ url, name, video }: PhotoFile, init: RequestInit = {}): Promise<void> {
  try {
    await (video ? saveLargeMediaFile(url, name, init) : saveMediaFile(url, name, init));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      throw new FilesNotFoundError(`${url} has no file`, { cause: error });
    }
    throw error;
  }
}
