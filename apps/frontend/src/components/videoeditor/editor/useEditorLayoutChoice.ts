import { useMediaQuery } from "@mantine/hooks";
import type { EditorLayout } from "./EditorContext";

export const DESKTOP_QUERY = "(min-width: 900px) and (min-height: 600px) and (pointer: fine)";

export function useEditorLayoutChoice(): EditorLayout {
  const desktop = useMediaQuery(DESKTOP_QUERY, true, { getInitialValueInEffect: false }) ?? true;
  return desktop ? "desktop" : "phone";
}
