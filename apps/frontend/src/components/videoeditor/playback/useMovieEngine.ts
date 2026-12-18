import { useEffect, useState } from "react";
import { createMovieEngine, type EngineInput, type EngineOptions, type MovieEngine } from "./engine";

export function useMovieEngine(input: EngineInput, options?: EngineOptions): MovieEngine {
  const [engine] = useState(() => createMovieEngine(options));
  useEffect(() => () => engine.dispose(), [engine]);
  const { document, media, musicUrl } = input;
  useEffect(() => {
    engine.load({ document, media, musicUrl });
  }, [engine, document, media, musicUrl]);
  return engine;
}
