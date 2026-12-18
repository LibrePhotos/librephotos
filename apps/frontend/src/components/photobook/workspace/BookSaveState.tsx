import { Loader, Text, Tooltip } from "@mantine/core";
import { IconCloudCheck, IconCloudX } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import topClasses from "../../videoeditor/topbar/TopBar.module.css";
import { useBook } from "../editor/EditorContext";

export function BookSaveState(): ReactNode {
  const { t } = useTranslation();
  const { save } = useBook();
  if (save.status === "failed" || save.status === "conflict") {
    return (
      <Tooltip label={t("photoBookEditor.saveFailed")}>
        <Text component="span" size="sm" c="red" className={topClasses.saved} role="status">
          <IconCloudX size={16} />
          {t("photoBookEditor.notSaved")}
        </Text>
      </Tooltip>
    );
  }
  const saved = save.status === "saved";
  return (
    <Text component="span" size="sm" c="dimmed" className={topClasses.saved} role="status">
      {saved ? <IconCloudCheck size={16} /> : <Loader size={12} color="gray" />}
      {saved ? t("photoBookEditor.saved") : t("photoBookEditor.saving")}
    </Text>
  );
}
