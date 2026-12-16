import { ActionIcon, type TextInputProps } from "@mantine/core";
import { IconKey } from "@tabler/icons-react";
import React, { useRef } from "react";
import { useTranslation } from "react-i18next";
import { canOpenSavedPasswords, openSavedPasswords } from "../../util/savedPasswords";

type KeyProps = Pick<TextInputProps, "leftSection" | "leftSectionPointerEvents">;

export function useSavedPasswordKey(): KeyProps & { ref: React.RefObject<HTMLInputElement | null> } {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement>(null);
  if (!canOpenSavedPasswords()) return { ref };
  return {
    ref,
    leftSectionPointerEvents: "all",
    leftSection: (
      <ActionIcon
        variant="subtle"
        color="gray"
        title={t("login.savedpasswords")}
        aria-label={t("login.savedpasswords")}
        onClick={() => {
          if (ref.current) openSavedPasswords(ref.current);
        }}
      >
        <IconKey size={16} />
      </ActionIcon>
    ),
  };
}
