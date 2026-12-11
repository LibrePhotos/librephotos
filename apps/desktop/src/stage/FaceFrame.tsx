import { useEffect, useState } from "react";
import { remoteMediaUrl } from "../ipc";
import { load, peek, type Dims } from "../lib/imageCache";
import { facePlacement, useFaceHover } from "../viewer/faceHover";

export function FaceFrame({ path }: { path: string }) {
  const hover = useFaceHover(path);
  const url = hover ? remoteMediaUrl(hover.frameSrc) : null;
  const [frame, setFrame] = useState<{ url: string; dims: Dims } | null>(null);
  useEffect(() => {
    if (url === null) return;
    const cached = peek(url);
    if (cached) {
      setFrame({ url, dims: cached });
      return;
    }
    const ac = new AbortController();
    load(url, ac.signal).then(
      dims => setFrame({ url, dims }),
      () => undefined,
    );
    return () => ac.abort();
  }, [url]);
  if (!hover || !frame || frame.url !== url) return null;
  const at = facePlacement(hover.box, frame.dims);
  if (!at) return null;
  return (
    <svg className="stage-face" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true" data-testid="face-frame">
      <rect className="stage-face-shade" x={at.x} y={at.y} width={at.w} height={at.h} />
      <rect className="stage-face-line" x={at.x} y={at.y} width={at.w} height={at.h} />
    </svg>
  );
}
