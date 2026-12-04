import { Button, Group, Text } from "@mantine/core";
import type { ReactNode } from "react";
import React from "react";
import { useTranslation } from "react-i18next";

type Props = Readonly<{
  message: ReactNode;
  onUndo: () => void;
  onHold: (held: boolean) => void;
}>;

export function ToastWithUndo({ message, onUndo, onHold }: Props) {
  const { t } = useTranslation();
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Text size="sm">{message}</Text>
      {/* A long message must not squeeze the button to "Un" (#2754's twins line) */}
      <Button
        variant="subtle"
        size="compact-sm"
        flex="none"
        onClick={onUndo}
        onFocus={() => onHold(true)}
        onBlur={() => onHold(false)}
      >
        {t("toasts.undo")}
      </Button>
    </Group>
  );
}
