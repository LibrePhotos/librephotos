import type { ColorLabel, Pick } from "@librephotos/api-client";
import { createContext, useContext } from "react";

/**
 * What the lightbox's keyboard shortcuts ask its parts to do. ContentViewer owns the keys and emits;
 * the toolbar and the video player subscribe. ContentViewer creates one instance per lightbox and
 * hands it down by context, so a command reaches the lightbox that asked and no other listener on
 * the page.
 */
type LightboxCommandArgs = {
  favorite: [];
  /** A 0-5 star rating, in stars mode. */
  rate: [rating: number];
  colorLabel: [label: ColorLabel];
  pick: [pick: Pick];
  hide: [];
  archive: [];
  public: [];
  delete: [];
  /** Open the photo editor on the photo shown (E). */
  edit: [];
  /** Seconds to move the playhead; negative goes back. */
  seek: [seconds: number];
  /** Play from the moment a face appears (#2762); `name` is its person's, empty when unnamed. */
  seekTo: [seconds: number, name: string];
};

type LightboxCommand = keyof LightboxCommandArgs;

type LightboxCommandHandler<C extends LightboxCommand> = (...args: LightboxCommandArgs[C]) => void;

export type LightboxCommands = {
  emit: <C extends LightboxCommand>(command: C, ...args: LightboxCommandArgs[C]) => void;
  /** Subscribes to a command; the returned function unsubscribes. */
  on: <C extends LightboxCommand>(command: C, handler: LightboxCommandHandler<C>) => () => void;
};

export function createLightboxCommands(): LightboxCommands {
  const handlers: { [C in LightboxCommand]: Set<LightboxCommandHandler<C>> } = {
    favorite: new Set(),
    rate: new Set(),
    colorLabel: new Set(),
    pick: new Set(),
    hide: new Set(),
    archive: new Set(),
    public: new Set(),
    delete: new Set(),
    edit: new Set(),
    seek: new Set(),
    seekTo: new Set(),
  };
  return {
    emit(command, ...args) {
      handlers[command].forEach(handler => handler(...args));
    },
    on(command, handler) {
      const subscribers = handlers[command];
      subscribers.add(handler);
      return () => {
        subscribers.delete(handler);
      };
    },
  };
}

// Outside a lightbox nothing emits and nothing is commanded: the default is inert, so a component
// that also renders on its own page (the video player in the photo route) needs no provider.
const NO_LIGHTBOX: LightboxCommands = {
  emit: () => {},
  on: () => () => {},
};

export const LightboxCommandsContext = createContext<LightboxCommands>(NO_LIGHTBOX);

export function useLightboxCommands(): LightboxCommands {
  return useContext(LightboxCommandsContext);
}
