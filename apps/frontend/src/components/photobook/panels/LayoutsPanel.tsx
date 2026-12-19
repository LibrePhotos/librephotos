import { Button, UnstyledButton } from "@mantine/core";
import { IconArrowsShuffle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../../common/DisabledReason";
import { Segmented } from "../../common/Segmented";
import { findPage } from "../document/edit";
import { useBook } from "../editor/EditorContext";
import { showSpread } from "../editor/selection";
import { applyLayout, layoutOfPage, layoutsFor, MAX_LAYOUT_PHOTOS, nextLayout, type Layout } from "../layout/layouts";
import { pageSizeOf } from "../layout/sizes";
import { sideOfPage } from "../layout/spreads";
import { FrameCounter } from "../toolbar/PageTools";
import { activePage, spreadPageIds } from "../toolbar/selected";
import { useBookView } from "../workspace/BookViewContext";
import { LayoutDiagram } from "./LayoutDiagram";
import { PanelFrame, SectionLabel } from "./PanelFrame";
import classes from "./Panels.module.css";

const COUNTS = Array.from({ length: MAX_LAYOUT_PHOTOS }, (_, index) => index + 1);

function PageSwitch({ pageId }: Readonly<{ pageId: string }>) {
  const { t } = useTranslation();
  const editor = useBook();
  const view = useBookView();
  const ids = spreadPageIds(editor.document, editor.selection.spread);
  if (ids.length < 2) return null;
  const nameOf = (id: string) => {
    const index = editor.document.pages.findIndex(page => page.id === id);
    return index === 0 ? t("photoBookEditor.toolbar.cover") : t("photoBookEditor.toolbar.page", { page: index });
  };
  return (
    <div className={classes.segments}>
      <Segmented
        value={pageId}
        aria-label={t("photoBookEditor.panels.whichPage")}
        onChange={id => {
          view.setTargetPage(id);
          if (editor.selection.items.length > 0) {
            editor.commands.select(showSpread(editor.selection, editor.selection.spread));
          }
        }}
        segments={ids.map(id => ({ value: id, label: nameOf(id) }))}
      />
    </div>
  );
}

function LayoutChoice({
  pageId,
  layout,
  number,
  current,
}: Readonly<{ pageId: string; layout: Layout; number: number; current: boolean }>) {
  const { t } = useTranslation();
  const editor = useBook();
  const page = findPage(editor.document, pageId);
  const filled = (page?.items ?? []).filter(item => item.kind === "photo" && item.photo_id !== null).length;
  const reason = filled > layout.frames.length ? t("photoBookEditor.panels.tooManyPhotos", { count: filled }) : null;
  return (
    <DisabledReason reason={reason} position="bottom">
      <UnstyledButton
        className={classes.layout}
        data-current={current || undefined}
        aria-pressed={current}
        aria-label={t("photoBookEditor.panels.layoutName", { count: layout.frames.length, number })}
        onClick={() => editor.commands.change(document => applyLayout(document, pageId, layout))}
      >
        <LayoutDiagram layout={layout} page={pageSizeOf(editor.document)} />
      </UnstyledButton>
    </DisabledReason>
  );
}

export function LayoutsPanel() {
  const { t } = useTranslation();
  const editor = useBook();
  const view = useBookView();
  const pageId = activePage(editor.document, editor.selection, view.targetPage);
  const { document } = editor;
  const size = pageSizeOf(document);
  const current = pageId === null ? null : layoutOfPage(document, pageId);
  const currentCount = current?.frames.length ?? 0;
  const side = (pageId === null ? null : sideOfPage(document, pageId)) ?? "right";
  const shuffleReason =
    pageId === null || nextLayout(document, pageId) === document ? t("photoBookEditor.toolbar.noOtherLayout") : null;
  return (
    <PanelFrame
      title={t("photoBookEditor.panels.layouts")}
      action={
        <DisabledReason reason={shuffleReason}>
          <Button
            size="compact-sm"
            variant="default"
            radius="xl"
            className={classes.headerButton}
            leftSection={<IconArrowsShuffle size={14} />}
            onClick={() => {
              if (pageId !== null) editor.commands.change(next => nextLayout(next, pageId));
            }}
          >
            {t("photoBookEditor.toolbar.shuffle")}
          </Button>
        </DisabledReason>
      }
    >
      {pageId !== null && <PageSwitch pageId={pageId} />}
      {pageId !== null && view.layout === "phone" && (
        <div className={classes.phoneCounter}>
          <FrameCounter pageId={pageId} />
        </div>
      )}
      {pageId !== null &&
        COUNTS.map(count => (
          <div key={count} className={classes.group}>
            <SectionLabel>{t("photoBookEditor.panels.photoCount", { count })}</SectionLabel>
            <div className={classes.layouts}>
              {layoutsFor(count, size, document.margin, document.gap, side).map((layout, index) => (
                <LayoutChoice
                  key={layout.id}
                  number={index + 1}
                  pageId={pageId}
                  layout={layout}
                  current={current !== null && currentCount === count && current.id === layout.id}
                />
              ))}
            </div>
          </div>
        ))}
    </PanelFrame>
  );
}
