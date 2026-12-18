import { CloseButton, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useBookView } from "../workspace/BookViewContext";
import classes from "./Panels.module.css";

export function PanelFrame({
  title,
  action,
  children,
}: Readonly<{ title: string; action?: ReactNode; children: ReactNode }>) {
  const { t } = useTranslation();
  const view = useBookView();
  return (
    <section className={classes.panel} aria-label={title} data-layout={view.layout}>
      <div className={classes.header}>
        <Text fw={700} size="md" className={classes.title}>
          {title}
        </Text>
        {action}
        {view.layout === "phone" && (
          <CloseButton size="xl" aria-label={t("photoBookEditor.panels.close")} onClick={() => view.openPanel(null)} />
        )}
      </div>
      <div className={classes.body}>{children}</div>
    </section>
  );
}

export function SectionLabel({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <Text size="xs" fw={600} c="dimmed" className={classes.sectionLabel}>
      {children}
    </Text>
  );
}
