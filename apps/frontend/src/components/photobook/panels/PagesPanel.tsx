import { ActionIcon, Menu, Text, UnstyledButton } from "@mantine/core";
import { IconCopy, IconDots, IconPlus, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../../common/DisabledReason";
import { SpreadView } from "../canvas/PageView";
import { useBook } from "../editor/EditorContext";
import { showSpread } from "../editor/selection";
import { spreadPages } from "../layout/spreads";
import { spreadPageIds } from "../toolbar/selected";
import { useBookView } from "../workspace/BookViewContext";
import { PanelFrame } from "./PanelFrame";
import classes from "./Panels.module.css";
import { addPagesAfter, deleteSpread, deleteSpreadBlock, duplicateSpread, type SpreadChange } from "./spreadChanges";

const THUMB_WIDTH = 132;

function useSpreadName() {
  const { t } = useTranslation();
  const editor = useBook();
  return (spread: number) => {
    const numbers = spreadPageIds(editor.document, spread).map(id =>
      editor.document.pages.findIndex(page => page.id === id)
    );
    const first = numbers[0] ?? 0;
    const last = numbers.at(-1) ?? first;
    if (first === 0) return t("photoBookEditor.toolbar.cover");
    return first === last ? String(first) : `${first}–${last}`;
  };
}

function SpreadMenu({ spread }: Readonly<{ spread: number }>) {
  const { t } = useTranslation();
  const editor = useBook();
  const apply = (change: (document: typeof editor.document, spread: number) => SpreadChange) => {
    const result = change(editor.document, spread);
    if (result.document === editor.document) return;
    editor.commands.change(() => result.document, showSpread(editor.selection, result.spread));
  };
  const blocked = deleteSpreadBlock(editor.document, spread) === null ? null : t("photoBookEditor.panels.onlyPages");
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon
          variant="filled"
          color="dark"
          size="sm"
          radius="xl"
          className={classes.spreadMenu}
          aria-label={t("photoBookEditor.panels.spreadActions")}
        >
          <IconDots size={14} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={<IconPlus size={16} />} onClick={() => apply(addPagesAfter)}>
          {t("photoBookEditor.panels.addPages")}
        </Menu.Item>
        <Menu.Item leftSection={<IconCopy size={16} />} onClick={() => apply(duplicateSpread)}>
          {t("photoBookEditor.panels.duplicate")}
        </Menu.Item>
        <DisabledReason reason={blocked}>
          <Menu.Item leftSection={<IconTrash size={16} />} color="red" onClick={() => apply(deleteSpread)}>
            {t("photoBookEditor.panels.delete")}
          </Menu.Item>
        </DisabledReason>
      </Menu.Dropdown>
    </Menu>
  );
}

export function PagesPanel() {
  const { t } = useTranslation();
  const editor = useBook();
  const view = useBookView();
  const nameOf = useSpreadName();
  return (
    <PanelFrame title={t("photoBookEditor.panels.pages")}>
      <div className={classes.spreads}>
        {editor.spreads.map(spread => {
          const current = spread.index === editor.selection.spread;
          const name = nameOf(spread.index);
          return (
            <div key={spread.index} className={classes.spread} data-current={current || undefined}>
              <UnstyledButton
                className={classes.spreadButton}
                aria-current={current || undefined}
                aria-label={t("photoBookEditor.panels.goTo", { name })}
                onClick={() => {
                  editor.commands.select(showSpread(editor.selection, spread.index));
                  if (view.layout === "phone") view.openPanel(null);
                }}
              >
                <div className={classes.spreadPicture}>
                  <SpreadView
                    document={editor.document}
                    spreadIndex={spread.index}
                    photos={editor.photos}
                    width={spreadPages(spread).length === 1 ? THUMB_WIDTH / 2 : THUMB_WIDTH}
                  />
                </div>
                <Text size="xs" fw={current ? 700 : 500} c={current ? undefined : "dimmed"}>
                  {name}
                </Text>
              </UnstyledButton>
              <SpreadMenu spread={spread.index} />
            </div>
          );
        })}
      </div>
    </PanelFrame>
  );
}
