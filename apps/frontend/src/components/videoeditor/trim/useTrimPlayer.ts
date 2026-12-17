import { useCallback, useEffect, useState } from "react";
import { createTrimPlayer, type TrimPlayer, type TrimSource } from "../playback/trimPlayer";
import { useStore } from "../playback/useStore";

export function useTrimPlayer(source: TrimSource) {
  const [player] = useState<TrimPlayer>(() => createTrimPlayer());
  const state = useStore(player.state);
  const { url, convertedUrl, startConverted } = source;
  useEffect(() => {
    player.load({ url, convertedUrl, startConverted });
  }, [player, url, convertedUrl, startConverted]);
  useEffect(() => () => player.dispose(), [player]);
  const attach = useCallback(
    (element: HTMLDivElement | null) => {
      if (element) player.attach(element);
    },
    [player]
  );
  return { player, state, attach };
}
