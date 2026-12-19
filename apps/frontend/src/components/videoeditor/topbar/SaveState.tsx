import { Loader, Text, Tooltip } from "@mantine/core";
import { IconCloudCheck, IconCloudX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useEditor } from "../editor/EditorContext";
import classes from "./TopBar.module.css";

export function SaveState() {
  const { t } = useTranslation();
  const { save } = useEditor();
  const status = save.status;
  if (status === "failed" || status === "conflict") {
    return (
      <Tooltip label={t("movieEditor.saveFailedRetry")}>
        <Text component="span" size="sm" c="red" className={classes.saved} role="status">
          <IconCloudX size={16} />
          {t("movieEditor.notSaved")}
        </Text>
      </Tooltip>
    );
  }
  return (
    <Text component="span" size="sm" c="dimmed" className={classes.saved} role="status">
      {status === "saved" ? <IconCloudCheck size={16} /> : <Loader size={12} color="gray" />}
      {status === "saved" ? t("movieEditor.saved") : t("movieEditor.saving")}
    </Text>
  );
}
