import { VisuallyHidden } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useHasNewNames } from "./useNewNames";

export function NewNamesDot({ className }: Readonly<{ className: string | undefined }>) {
  const { t } = useTranslation();
  const hasNewNames = useHasNewNames();
  if (!hasNewNames) return null;
  return (
    <span className={className} data-new-names>
      <VisuallyHidden>{t("nameSharing.newNames")}</VisuallyHidden>
    </span>
  );
}
