import { Text } from "@mantine/core";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { BookPanelId } from "../workspace/BookViewContext";
import { BOOK_PANELS } from "./panelList";
import classes from "./Panels.module.css";

export function BookPanel({ id }: Readonly<{ id: BookPanelId }>): ReactNode {
  const { t } = useTranslation();
  const entry = BOOK_PANELS.find(panel => panel.id === id);
  return (
    <div className={classes.panel} data-panel={id}>
      <div className={classes.header}>
        <Text fw={600}>{entry === undefined ? "" : t(entry.label)}</Text>
      </div>
      <div className={classes.body} />
    </div>
  );
}
