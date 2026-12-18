import type { ReactNode } from "react";
import classes from "./Toolbar.module.css";

export function SelectionToolbar({ compact = false }: Readonly<{ compact?: boolean }>): ReactNode {
  return <div className={compact ? classes.compact : classes.row} />;
}
