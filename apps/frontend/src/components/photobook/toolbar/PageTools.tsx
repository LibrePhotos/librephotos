import { ActionIcon, Text } from "@mantine/core";
import { IconArrowsShuffle, IconLayoutDashboard, IconMinus, IconPalette, IconPlus } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../../common/DisabledReason";
import { useBook } from "../editor/EditorContext";
import { aspectFrom } from "../editor/photoAspect";
import { nextLayout } from "../layout/layouts";
import { useBookView } from "../workspace/BookViewContext";
import {
  addFrame,
  addFrameBlock,
  frameCount,
  removeFrame,
  removeFrameBlock,
  type FrameChangeBlock,
} from "./frameCount";
import { activePage, spreadPageIds } from "./selected";
import classes from "./Toolbar.module.css";
import { ToolButton } from "./ToolButton";

const BLOCK_KEYS = {
  most: "photoBookEditor.toolbar.mostPhotos",
  full: "photoBookEditor.toolbar.pageFull",
  noEmpty: "photoBookEditor.toolbar.noEmptyFrame",
  none: "photoBookEditor.toolbar.noFrames",
} as const;

function useBlockText(block: FrameChangeBlock): string | null {
  const { t } = useTranslation();
  return block === null ? null : t(BLOCK_KEYS[block]);
}

function SpreadName() {
  const { t } = useTranslation();
  const editor = useBook();
  const numbers = spreadPageIds(editor.document, editor.selection.spread).map(id =>
    editor.document.pages.findIndex(page => page.id === id)
  );
  const first = numbers[0] ?? 0;
  const last = numbers.at(-1) ?? first;
  const name =
    first === 0
      ? t("photoBookEditor.toolbar.cover")
      : first === last
        ? t("photoBookEditor.toolbar.page", { page: first })
        : t("photoBookEditor.toolbar.pages", { from: first, to: last });
  return (
    <Text fw={700} size="sm" className={classes.name}>
      {name}
    </Text>
  );
}

export function FrameCounter({ pageId }: Readonly<{ pageId: string }>) {
  const { t } = useTranslation();
  const editor = useBook();
  const aspectOf = (photoId: string) => aspectFrom(editor.photos[photoId]);
  const count = frameCount(editor.document, pageId);
  const less = useBlockText(removeFrameBlock(editor.document, pageId));
  const more = useBlockText(addFrameBlock(editor.document, pageId));
  return (
    <div className={classes.counter}>
      <DisabledReason reason={less} label={t("photoBookEditor.toolbar.fewerPhotos")}>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="md"
          radius="xl"
          className={classes.icon}
          aria-label={t("photoBookEditor.toolbar.fewerPhotos")}
          onClick={() => editor.commands.change(document => removeFrame(document, pageId, aspectOf))}
        >
          <IconMinus size={14} />
        </ActionIcon>
      </DisabledReason>
      <Text size="sm" fw={600} className={classes.count}>
        {t("photoBookEditor.toolbar.photoCount", { count })}
      </Text>
      <DisabledReason reason={more} label={t("photoBookEditor.toolbar.morePhotos")}>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="md"
          radius="xl"
          className={classes.icon}
          aria-label={t("photoBookEditor.toolbar.morePhotos")}
          onClick={() => editor.commands.change(document => addFrame(document, pageId, aspectOf))}
        >
          <IconPlus size={14} />
        </ActionIcon>
      </DisabledReason>
    </div>
  );
}

export function PageTools({ compact }: Readonly<{ compact: boolean }>) {
  const { t } = useTranslation();
  const editor = useBook();
  const view = useBookView();
  const pageId = activePage(editor.document, editor.selection, view.targetPage);
  const shuffled = pageId === null ? editor.document : nextLayout(editor.document, pageId);
  const shuffle = (
    <ToolButton
      label={t("photoBookEditor.toolbar.shuffle")}
      icon={<IconArrowsShuffle size={16} />}
      iconOnly={compact}
      reason={shuffled === editor.document ? t("photoBookEditor.toolbar.noOtherLayout") : null}
      onClick={() => {
        if (pageId !== null) editor.commands.change(document => nextLayout(document, pageId));
      }}
    />
  );
  return (
    <>
      {!compact && <SpreadName />}
      <ToolButton
        label={t("photoBookEditor.panels.layouts")}
        icon={<IconLayoutDashboard size={16} />}
        iconOnly={compact}
        pressed={view.panel === "layouts"}
        onClick={() => view.openPanel(view.panel === "layouts" && !compact ? null : "layouts")}
      />
      <ToolButton
        label={t("photoBookEditor.panels.background")}
        icon={<IconPalette size={16} />}
        iconOnly={compact}
        pressed={view.panel === "background"}
        onClick={() => view.openPanel(view.panel === "background" && !compact ? null : "background")}
      />
      {shuffle}
      {pageId !== null && <FrameCounter pageId={pageId} />}
    </>
  );
}
