import { ActionIcon, type ActionIconProps } from "@mantine/core";
import type { ReactNode } from "react";
import { DisabledReason } from "../../common/DisabledReason";

export type EditorButtonProps = Readonly<{
  label: string;
  shortcut?: string;
  reason?: string | null;
  onClick?: () => void;
  pressed?: boolean;
  size?: ActionIconProps["size"];
  children: ReactNode;
}>;

export function EditorButton({ label, shortcut, reason, onClick, pressed, size = "lg", children }: EditorButtonProps) {
  return (
    <DisabledReason reason={reason} label={shortcut === undefined ? label : `${label} (${shortcut})`}>
      <ActionIcon
        variant={pressed === true ? "light" : "subtle"}
        color="gray"
        size={size}
        aria-label={label}
        aria-pressed={pressed}
        onClick={onClick}
      >
        {children}
      </ActionIcon>
    </DisabledReason>
  );
}
