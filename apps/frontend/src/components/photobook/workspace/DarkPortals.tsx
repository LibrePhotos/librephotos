import { MantineThemeProvider, type MantineThemeOverride } from "@mantine/core";
import { useMemo, useState, type ReactNode } from "react";
import { EDITOR_PORTALS } from "../../shortcuts/fullScreenEditor";
import classes from "./Workspace.module.css";

export function DarkPortals({ children }: Readonly<{ children: ReactNode }>): ReactNode {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const theme = useMemo<MantineThemeOverride>(
    () => ({ components: { Portal: { defaultProps: { target: host ?? undefined } } } }),
    [host]
  );
  return (
    <>
      <MantineThemeProvider theme={theme}>{children}</MantineThemeProvider>
      <div ref={setHost} className={classes.portals} {...{ [EDITOR_PORTALS]: "" }} />
    </>
  );
}
