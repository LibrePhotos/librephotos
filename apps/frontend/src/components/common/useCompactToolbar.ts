import { useMantineTheme } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { createContext, use } from "react";

export const CompactToolbarContext = createContext(false);

export function useCompactToolbar(): boolean {
  const theme = useMantineTheme();
  const phone = useMediaQuery(`(max-width: ${theme.breakpoints.sm})`, undefined, { getInitialValueInEffect: false });
  const narrowHeader = use(CompactToolbarContext);
  return narrowHeader || phone;
}
