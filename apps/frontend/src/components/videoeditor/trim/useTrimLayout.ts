import { useMediaQuery } from "@mantine/hooks";
import { useCompactViewer } from "../../lightbox/useCompactViewer";

export type TrimLayout = "phone" | "landscape" | "desktop";

const SHORT_SCREEN = "(max-height: 520px)";

export function trimLayoutOf(narrow: boolean, short: boolean): TrimLayout {
  if (narrow) return "phone";
  return short ? "landscape" : "desktop";
}

export function useTrimLayout(): TrimLayout {
  const narrow = useCompactViewer();
  const short = useMediaQuery(SHORT_SCREEN, undefined, { getInitialValueInEffect: false });
  return trimLayoutOf(narrow, short);
}
