import { ActionIcon, Button } from "@mantine/core";
import type { ReactNode } from "react";
import { DisabledReason } from "../../common/DisabledReason";
import classes from "./Toolbar.module.css";

export type ToolButtonProps = Readonly<{
  label: string;
  icon: ReactNode;
  onClick?: () => void;
  reason?: string | null;
  pressed?: boolean;
  iconOnly?: boolean;
  shortcut?: string;
}>;

export function ToolButton({ label, icon, onClick, reason, pressed, iconOnly = false, shortcut }: ToolButtonProps) {
  const tip = shortcut === undefined ? label : `${label} (${shortcut})`;
  if (iconOnly) {
    return (
      <DisabledReason reason={reason} label={tip}>
        <ActionIcon
          variant={pressed === true ? "light" : "subtle"}
          color="gray"
          size="lg"
          aria-label={label}
          aria-pressed={pressed}
          onClick={onClick}
          className={classes.icon}
        >
          {icon}
        </ActionIcon>
      </DisabledReason>
    );
  }
  return (
    <DisabledReason reason={reason} label={shortcut === undefined ? undefined : tip}>
      <Button
        variant={pressed === true ? "light" : "subtle"}
        color="gray"
        size="compact-sm"
        leftSection={icon}
        aria-pressed={pressed}
        onClick={onClick}
        className={classes.button}
      >
        {label}
      </Button>
    </DisabledReason>
  );
}
