import React, { type ReactNode } from "react";
import classes from "./SettingsArea.module.css";

export function SettingsPart({ children }: Readonly<{ children: ReactNode }>) {
  return <div className={classes.part}>{children}</div>;
}
