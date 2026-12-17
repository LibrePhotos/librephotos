import { useHotkeys } from "@mantine/hooks";
import type { TrimPlayer } from "../playback/trimPlayer";

type Keys = Readonly<{
  player: TrimPlayer;
  setIn: () => void;
  setOut: () => void;
  undo: () => void;
  redo: () => void;
  save: () => void;
  close: () => void;
  enabled: boolean;
}>;

const onButton = (event: KeyboardEvent) => event.target instanceof HTMLButtonElement;

export function useTrimKeys({ player, setIn, setOut, undo, redo, save, close, enabled }: Keys) {
  const when = (action: () => void) => (event: KeyboardEvent) => {
    if (!enabled) return;
    event.preventDefault();
    action();
  };
  useHotkeys([
    [
      "space",
      event => {
        if (!enabled || onButton(event)) return;
        event.preventDefault();
        player.toggle();
      },
    ],
    ["k", when(player.pause)],
    ["l", when(player.play)],
    ["i", when(setIn)],
    ["o", when(setOut)],
    ["ArrowLeft", when(() => player.step(-1))],
    ["ArrowRight", when(() => player.step(1))],
    ["shift+ArrowLeft", when(() => player.step(-30))],
    ["shift+ArrowRight", when(() => player.step(30))],
    ["mod+z", when(undo)],
    ["mod+shift+z", when(redo)],
    ["mod+s", when(save)],
    ["Escape", when(close)],
  ]);
}
