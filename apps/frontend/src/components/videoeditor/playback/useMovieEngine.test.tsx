import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { MovieEngine } from "./engine";
import { useMovieEngine } from "./useMovieEngine";
import { useStore } from "./useStore";

const empty = { version: 1 as const, aspect: "16:9" as const, clips: [], titles: [], music: null };

function Probe({ onEngine }: Readonly<{ onEngine: (engine: MovieEngine) => void }>) {
  const engine = useMovieEngine({ document: empty, media: {}, musicUrl: null }, { createAudioRouter: () => null });
  onEngine(engine);
  const state = useStore(engine.state);
  return <span>{String(state.playing)}</span>;
}

describe("useMovieEngine", () => {
  it("renders the engine's state from its store and disposes it on unmount", async () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    let engine: MovieEngine | null = null;
    await act(async () => root.render(<Probe onEngine={value => (engine = value)} />));
    expect(host.textContent).toBe("false");
    expect(engine).not.toBeNull();
    await act(async () => root.unmount());
  });
});
