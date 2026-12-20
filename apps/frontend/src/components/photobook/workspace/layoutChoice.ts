import { useMediaQuery } from "@mantine/hooks";
import type { BookView } from "./BookViewContext";

export type Screen = Readonly<{ width: number; height: number; coarse: boolean }>;

const NARROW = 900;
const SHORT = 600;
const FLAT = 500;

export function bookLayoutFor(screen: Screen): BookView["layout"] {
  if (screen.width < NARROW) return "phone";
  return screen.height < SHORT && screen.coarse ? "phone" : "desktop";
}

export function phoneLandscapeFor(screen: Screen): boolean {
  return screen.height < FLAT && screen.width > screen.height;
}

const useQuery = (text: string) => useMediaQuery(text, false, { getInitialValueInEffect: false }) ?? false;

export function useScreen(): Screen {
  const narrow = useQuery(`(max-width: ${NARROW - 0.02}px)`);
  const short = useQuery(`(max-height: ${SHORT - 0.02}px)`);
  const flat = useQuery(`(max-height: ${FLAT - 0.02}px) and (orientation: landscape)`);
  const coarse = useQuery("(pointer: coarse)");
  return {
    width: narrow ? NARROW - 1 : NARROW,
    height: flat ? FLAT - 1 : short ? SHORT - 1 : SHORT,
    coarse,
  };
}
