import { PHOTO_BOOK_MAX_PAGES } from "@librephotos/api-client";
import { ActionIcon, Menu, Text, UnstyledButton } from "@mantine/core";
import { IconCopy, IconDots, IconPlus, IconTrash } from "@tabler/icons-react";
import type { ParseKeys } from "i18next";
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
import {
  addPagesAfter,
  deleteSpread,
  duplicateSpread,
  spreadBlocks,
  type SpreadBlock,
  type SpreadChange,
} from "./spreadChanges";
import { useDeletedToast } from "./useDeletedToast";

const REMOVE_REASONS: Readonly<Record<SpreadBlock, ParseKeys>> = {
  only: "photoBookEditor.strip.lastPages",
  cover: "photoBookEditor.strip.coverStays",
  last: "photoBookEditor.strip.lastPages",
  full: "photoBookEditor.strip.bookFull",
};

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
  const deleted = useDeletedToast();
  const apply = (change: (document: typeof editor.document, spread: number) => SpreadChange) => {
    const result = change(editor.document, spread);
    if (result.document === editor.document) return result;
    editor.commands.change(() => result.document, showSpread(editor.selection, result.spread));
    return result;
  };
  const blocks = spreadBlocks(editor.document, spread);
  const blocked = blocks.remove === null ? null : t(REMOVE_REASONS[blocks.remove]);
  const full = blocks.duplicate === "full" ? t("photoBookEditor.strip.bookFull") : null;
  const noRoom = editor.document.pages.length + 2 > PHOTO_BOOK_MAX_PAGES ? t("photoBookEditor.strip.bookFull") : null;
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          radius="xl"
          className={classes.spreadMenu}
          aria-label={t("photoBookEditor.panels.spreadActions")}
        >
          <IconDots size={14} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <DisabledReason reason={noRoom}>
          <Menu.Item leftSection={<IconPlus size={16} />} onClick={() => apply(addPagesAfter)}>
            {t("photoBookEditor.panels.addPages")}
          </Menu.Item>
        </DisabledReason>
        {blocks.duplicate !== "cover" && (
          <DisabledReason reason={full}>
            <Menu.Item leftSection={<IconCopy size={16} />} onClick={() => apply(duplicateSpread)}>
              {t("photoBookEditor.panels.duplicate")}
            </Menu.Item>
          </DisabledReason>
        )}
        <DisabledReason reason={blocked}>
          <Menu.Item
            leftSection={<IconTrash size={16} />}
            color="red"
            onClick={() => deleted(editor.document, apply(deleteSpread).document)}
          >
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
              </UnstyledButton>
              <div className={classes.spreadFooter}>
                <Text size="xs" fw={current ? 700 : 500} c={current ? undefined : "dimmed"}>
                  {name}
                </Text>
                <SpreadMenu spread={spread.index} />
              </div>
            </div>
          );
        })}
      </div>
    </PanelFrame>
  );
}
