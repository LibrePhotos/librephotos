import { isAbort } from "../media/limit";
import { posterFrame } from "../media/seekingFrames";

const LIMIT = 240;
const pictures = new Map<string, Promise<ImageBitmap | null>>();

export function pictureBitmap(url: string, height: number): Promise<ImageBitmap | null> {
  const key = `${url}|${height}`;
  const known = pictures.get(key);
  if (known !== undefined) {
    pictures.delete(key);
    pictures.set(key, known);
    return known;
  }
  const loading = posterFrame(url, height, new AbortController().signal).catch((error: unknown) => {
    pictures.delete(key);
    if (isAbort(error)) throw error;
    return null;
  });
  pictures.set(key, loading);
  for (const old of pictures.keys()) {
    if (pictures.size <= LIMIT) break;
    pictures.delete(old);
  }
  return loading;
}
