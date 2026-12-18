import { useEffect, useState } from "react";
import { isAbort } from "../media/limit";
import { sharedMediaReader } from "../shared/mediaReader";

type Known = Readonly<{ url: string; sound: boolean | null }>;

export function useHasSound(url: string): boolean | null {
  const [known, setKnown] = useState<Known | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    sharedMediaReader()
      .hasAudio(url, controller.signal)
      .then(
        sound => setKnown({ url, sound }),
        (error: unknown) => {
          if (!isAbort(error)) setKnown({ url, sound: null });
        }
      );
    return () => controller.abort();
  }, [url]);
  return known !== null && known.url === url ? known.sound : null;
}
