import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BOOK_PANELS, type BookPanelEntry } from "../panels/panelList";
import { useBookView } from "./BookViewContext";
import classes from "./Workspace.module.css";

function RailButton({ entry }: Readonly<{ entry: BookPanelEntry }>): ReactNode {
  const { t } = useTranslation();
  const view = useBookView();
  const open = view.panel === entry.id;
  const Icon = entry.icon;
  return (
    <UnstyledButton
      className={classes.railButton}
      data-active={open || undefined}
      aria-pressed={open}
      onClick={() => view.openPanel(open ? null : entry.id)}
    >
      <Icon size={22} stroke={1.5} />
      <span>{t(entry.label)}</span>
    </UnstyledButton>
  );
}

export function Rail(): ReactNode {
  const { t } = useTranslation();
  return (
    <nav className={classes.rail} aria-label={t("photoBookEditor.panelsLabel")}>
      {BOOK_PANELS.filter(entry => entry.place === "top").map(entry => (
        <RailButton key={entry.id} entry={entry} />
      ))}
      <span className={classes.railSpacer} />
      {BOOK_PANELS.filter(entry => entry.place === "bottom").map(entry => (
        <RailButton key={entry.id} entry={entry} />
      ))}
    </nav>
  );
}
