import { Badge } from "@mantine/core";
import React from "react";
import type { ReactNode } from "react";
import classes from "./ShareChip.module.css";

type Props = Readonly<{ shared: boolean; icon?: ReactNode; children: ReactNode }>;

export function ShareChip({ shared, icon, children }: Props) {
  return (
    <Badge
      size="sm"
      variant="light"
      color={shared ? "green" : "gray"}
      tt="none"
      leftSection={icon}
      className={shared ? classes.shared : classes.notShared}
    >
      {children}
    </Badge>
  );
}
