import { Button } from "@mantine/core";
import { IconDownload } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

export function DownloadPdf({ compact = false }: Readonly<{ compact?: boolean }>): ReactNode {
  const { t } = useTranslation();
  return (
    <Button size={compact ? "xs" : "sm"} leftSection={compact ? undefined : <IconDownload size={16} />}>
      {compact ? t("photoBookEditor.export.pdf") : t("photoBookEditor.export.download")}
    </Button>
  );
}
