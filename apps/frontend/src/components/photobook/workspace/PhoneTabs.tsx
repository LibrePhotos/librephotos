import { ActionIcon, Text, UnstyledButton } from "@mantine/core";
import { IconX } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BookPanel } from "../panels/BookPanel";
import { BOOK_PANELS } from "../panels/panelList";
import { useBookView, type BookPanelId } from "./BookViewContext";
import classes from "./Workspace.module.css";

export function PhoneTabs(): ReactNode {
  const { t } = useTranslation();
  const view = useBookView();
  return (
    <nav className={classes.tabs} aria-label={t("photoBookEditor.panelsLabel")}>
      {BOOK_PANELS.filter(entry => entry.place === "top").map(entry => {
        const Icon = entry.icon;
        const open = view.panel === entry.id;
        return (
          <UnstyledButton
            key={entry.id}
            className={classes.tab}
            data-active={open || undefined}
            aria-pressed={open}
            onClick={() => view.openPanel(open ? null : entry.id)}
          >
            <Icon size={24} stroke={1.5} />
            <span>{t(entry.label)}</span>
          </UnstyledButton>
        );
      })}
    </nav>
  );
}

export function PanelSheet({ panel }: Readonly<{ panel: BookPanelId }>): ReactNode {
  const { t } = useTranslation();
  const view = useBookView();
  const entry = BOOK_PANELS.find(candidate => candidate.id === panel);
  return (
    <section className={classes.sheet} aria-label={entry === undefined ? undefined : t(entry.label)}>
      <div className={classes.sheetHandle}>
        <Text size="sm" fw={700}>
          {entry === undefined ? "" : t(entry.label)}
        </Text>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="lg"
          aria-label={t("photoBookEditor.closePanel")}
          onClick={() => view.openPanel(null)}
        >
          <IconX size={18} />
        </ActionIcon>
      </div>
      <div className={classes.sheetBody}>
        <BookPanel id={panel} />
      </div>
    </section>
  );
}
