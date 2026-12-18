import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { horizontalListSortingStrategy, SortableContext } from "@dnd-kit/sortable";
import { ActionIcon } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../../common/DisabledReason";
import { useBook } from "../editor/EditorContext";
import { showSpread } from "../editor/selection";
import { pageSizeOf } from "../layout/sizes";
import { spreadBounds } from "../layout/spreads";
import {
  addPagesAfter,
  deleteSpread,
  duplicateSpread,
  moveSpread,
  moveTarget,
  spreadBlocks,
  spreadPageIds,
  type SpreadBlock,
  type SpreadChange,
} from "../panels/spreadChanges";
import classes from "./Strip.module.css";
import { previewIndex, roomForPages, spreadNumbers } from "./stripOrder";
import { StripThumb, type ThumbActions, type ThumbBlocks } from "./StripThumb";

const THUMB_HEIGHT = 54;

function useThumbActions(): ThumbActions {
  const editor = useBook();
  const { commands, selection } = editor;
  const apply = (change: (document: typeof editor.document, spread: number) => SpreadChange, spread: number) => {
    const result = change(editor.document, spread);
    if (result.document !== editor.document)
      commands.change(() => result.document, showSpread(selection, result.spread));
  };
  return {
    go: spread => commands.select(showSpread(selection, spread)),
    addAfter: spread => apply(addPagesAfter, spread),
    duplicate: spread => apply(duplicateSpread, spread),
    remove: spread => apply(deleteSpread, spread),
  };
}

function useBlocks(): (index: number) => ThumbBlocks {
  const { t } = useTranslation();
  const { document } = useBook();
  const reasonOf = (block: SpreadBlock | null) => {
    if (block === "cover") return t("photoBookEditor.strip.coverStays");
    if (block === "only") return t("photoBookEditor.strip.lastPages");
    if (block === "full") return t("photoBookEditor.strip.bookFull");
    return null;
  };
  return index => {
    const blocks = spreadBlocks(document, index);
    return {
      add: roomForPages(document.pages.length) ? null : reasonOf("full"),
      duplicate: blocks.duplicate === "cover" ? "hidden" : reasonOf(blocks.duplicate),
      remove: reasonOf(blocks.remove),
      movable: blocks.move === null,
    };
  };
}

export function PageStrip(): ReactNode {
  const { t } = useTranslation();
  const editor = useBook();
  const { document, spreads, selection, commands } = editor;
  const actions = useThumbActions();
  const blocksOf = useBlocks();
  const groups = useMemo(() => spreadPageIds(document), [document]);
  const ids = groups.map(group => group[0] ?? "");
  const page = pageSizeOf(document);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [sorting, setSorting] = useState<Readonly<{ from: number; to: number }> | null>(null);
  const indexOfId = (id: UniqueIdentifier | undefined) => (id === undefined ? -1 : ids.indexOf(String(id)));
  const onDragOver = ({ active, over }: DragOverEvent) => {
    const from = indexOfId(active.id);
    const to = moveTarget(document, from, indexOfId(over?.id)) ?? from;
    setSorting(current => (current?.from === from && current.to === to ? current : { from, to }));
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setSorting(null);
    if (over === null || active.id === over.id) return;
    const result = moveSpread(document, indexOfId(active.id), indexOfId(over.id));
    if (result.document !== document) commands.change(() => result.document, showSpread(selection, result.spread));
  };
  const labelOf = (index: number) => {
    const shownAt = sorting === null ? index : previewIndex(index, sorting.from, sorting.to);
    const numbers = spreadNumbers(shownAt, document.pages.length);
    return numbers.length === 0 ? t("photoBookEditor.cover") : numbers.join("–");
  };
  const full = roomForPages(document.pages.length) ? null : t("photoBookEditor.strip.bookFull");
  const labelOfId = (id: UniqueIdentifier | undefined) => {
    const numbers = spreadNumbers(indexOfId(id), document.pages.length);
    return numbers.length === 0 ? t("photoBookEditor.cover") : numbers.join("–");
  };
  const accessibility = {
    screenReaderInstructions: { draggable: t("photoBookEditor.strip.moveTip") },
    announcements: {
      onDragStart: ({ active }: Pick<DragOverEvent, "active">) =>
        t("photoBookEditor.strip.moveStart", { label: labelOfId(active.id) }),
      onDragOver: ({ active, over }: Pick<DragOverEvent, "active" | "over">) =>
        over === null
          ? undefined
          : t("photoBookEditor.strip.moveOver", { label: labelOfId(active.id), over: labelOfId(over.id) }),
      onDragEnd: ({ active, over }: Pick<DragEndEvent, "active" | "over">) =>
        over === null || over.id === active.id
          ? t("photoBookEditor.strip.moveCancelled", { label: labelOfId(active.id) })
          : t("photoBookEditor.strip.moveDone", { label: labelOfId(active.id), over: labelOfId(over.id) }),
      onDragCancel: ({ active }: Pick<DragEndEvent, "active">) =>
        t("photoBookEditor.strip.moveCancelled", { label: labelOfId(active.id) }),
    },
  };
  const addButton = (index: number, between: boolean) => (
    <DisabledReason reason={full} label={t("photoBookEditor.strip.addPages")}>
      <ActionIcon
        className={between ? classes.addBetween : classes.add}
        radius="xl"
        size={between ? "sm" : "md"}
        variant="default"
        tabIndex={between ? -1 : undefined}
        aria-label={t("photoBookEditor.strip.addPages")}
        onClick={() => actions.addAfter(index)}
      >
        <IconPlus size={between ? 12 : 16} />
      </ActionIcon>
    </DisabledReason>
  );
  return (
    <nav
      className={classes.strip}
      aria-label={t("photoBookEditor.strip.label")}
      data-sorting={sorting !== null || undefined}
    >
      <DndContext
        sensors={sensors}
        accessibility={accessibility}
        collisionDetection={closestCenter}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => setSorting(null)}
      >
        <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
          {spreads.map(spread => {
            const bounds = spreadBounds(spread, page.w);
            const width = (THUMB_HEIGHT * bounds.w) / page.h;
            return (
              <Fragment key={ids[spread.index]}>
                <StripThumb
                  id={ids[spread.index] ?? ""}
                  index={spread.index}
                  label={labelOf(spread.index)}
                  width={width}
                  current={spread.index === selection.spread}
                  blocks={blocksOf(spread.index)}
                  actions={actions}
                />
                {spread.index < spreads.length - 1 && (
                  <span className={classes.gap}>{addButton(spread.index, true)}</span>
                )}
              </Fragment>
            );
          })}
        </SortableContext>
      </DndContext>
      {addButton(spreads.length - 1, false)}
    </nav>
  );
}
