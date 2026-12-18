import { useHotkeys } from "@mantine/hooks";
import type { TrimPlayer } from "../playback/trimPlayer";

type Keys = Readonly<{
  player: TrimPlayer;
  setIn: () => void;
  setOut: () => void;
  toStart: () => void;
  toEnd: () => void;
  undo: () => void;
  redo: () => void;
  save: () => void;
  close: () => void;
  help: () => void;
  enabled: boolean;
}>;

const onButton = (event: KeyboardEvent) => event.target instanceof HTMLButtonElement;

function trimKeyBindings({
  player,
  setIn,
  setOut,
  toStart,
  toEnd,
  undo,
  redo,
  save,
  close,
  help,
}: Omit<Keys, "enabled">) {
  return {
    k: player.pause,
    l: player.play,
    j: () => {
      player.pause();
      player.seek(Math.max(0, player.time.get() - 1));
    },
    i: setIn,
    o: setOut,
    Home: toStart,
    End: toEnd,
    ArrowLeft: () => player.step(-1),
    ArrowRight: () => player.step(1),
    "shift+ArrowLeft": () => player.step(-30),
    "shift+ArrowRight": () => player.step(30),
    "mod+z": undo,
    "mod+shift+z": redo,
    "mod+s": save,
    Escape: close,
    "?": help,
    "shift+?": help,
  };
}

export function useTrimKeys({ enabled, ...actions }: Keys) {
  const { player } = actions;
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
    ...Object.entries(trimKeyBindings(actions)).map(([key, action]): [string, (event: KeyboardEvent) => void] => [
      key,
      when(action),
    ]),
  ]);
}
