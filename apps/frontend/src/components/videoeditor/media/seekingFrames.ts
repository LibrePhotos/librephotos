import { fetchMedia } from "../../../api_client/media/mediaUrl";
import { abortError } from "./limit";

const SEEK_TIMEOUT_MS = 8000;

function once(target: EventTarget, ok: string, signal: AbortSignal, timeoutMs = SEEK_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (error?: unknown) => {
      clearTimeout(timer);
      target.removeEventListener(ok, onOk);
      target.removeEventListener("error", onError);
      signal.removeEventListener("abort", onAbort);
      if (error === undefined) resolve();
      else reject(error);
    };
    const onOk = () => done();
    const onError = () => done(new Error("media_error"));
    const onAbort = () => done(abortError());
    const timer = setTimeout(() => done(new Error("timeout")), timeoutMs);
    target.addEventListener(ok, onOk);
    target.addEventListener("error", onError);
    signal.addEventListener("abort", onAbort);
  });
}

function scaledWidth(width: number, height: number, target: number): number {
  return height > 0 ? Math.max(1, Math.round((width * target) / height)) : target;
}

export async function seekingVideoFrames(
  url: string,
  times: readonly number[],
  height: number,
  onFrame: (time: number, frame: ImageBitmap) => void,
  signal: AbortSignal
): Promise<void> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    video.src = url;
    if (video.readyState < 1) await once(video, "loadeddata", signal);
    const width = scaledWidth(video.videoWidth, video.videoHeight, height);
    for (const time of times) {
      if (signal.aborted) throw abortError();
      video.currentTime = time;
      await once(video, "seeked", signal);
      onFrame(
        time,
        await createImageBitmap(video, { resizeWidth: width, resizeHeight: height, resizeQuality: "medium" })
      );
    }
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

export async function posterFrame(url: string, height: number, signal: AbortSignal): Promise<ImageBitmap> {
  const response = await fetchMedia(url, { signal });
  const blob = await response.blob();
  const probe = await createImageBitmap(blob);
  const width = scaledWidth(probe.width, probe.height, height);
  probe.close();
  return createImageBitmap(blob, { resizeWidth: width, resizeHeight: height, resizeQuality: "medium" });
}
