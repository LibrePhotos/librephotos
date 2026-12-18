import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { horizontalListSortingStrategy, SortableContext } from "@dnd-kit/sortable";
import { ActionIcon, Tooltip } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { Fragment, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useBook } from "../editor/EditorContext";
import { showSpread } from "../editor/selection";
import { pageSizeOf } from "../layout/sizes";
import { spreadBounds } from "../layout/spreads";
import {
  addPagesAfter,
  deleteSpread,
  duplicateSpread,
  moveSpread,
  spreadBlocks,
  spreadPageIds,
  type SpreadBlock,
  type SpreadChange,
} from "../panels/spreadChanges";
import classes from "./Strip.module.css";
import { spreadNumbers } from "./stripOrder";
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

export function PageStrip(): ReactNode {
  const { t } = useTranslation();
  const editor = useBook();
  const { document, spreads, selection, commands } = editor;
  const actions = useThumbActions();
  const groups = useMemo(() => spreadPageIds(document), [document]);
  const ids = groups.map(group => group[0] ?? "");
  const page = pageSizeOf(document);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over === null || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    const result = moveSpread(document, from, to);
    if (result.document !== document) commands.change(() => result.document, showSpread(selection, result.spread));
  };
  const labelOf = (index: number) => {
    const numbers = spreadNumbers(index, document.pages.length);
    return numbers.length === 0 ? t("photoBookEditor.cover") : numbers.join("–");
  };
  const reasonOf = (block: SpreadBlock | null) => {
    if (block === "cover") return t("photoBookEditor.strip.coverStays");
    if (block === "only") return t("photoBookEditor.strip.lastPages");
    if (block === "full") return t("photoBookEditor.strip.bookFull");
    return null;
  };
  const thumbBlocks = (index: number): ThumbBlocks => {
    const blocks = spreadBlocks(document, index);
    return {
      duplicate: blocks.duplicate === "cover" ? "hidden" : reasonOf(blocks.duplicate),
      remove: reasonOf(blocks.remove),
      movable: blocks.move === null,
    };
  };
  const addButton = (index: number, key: string) => (
    <Tooltip key={key} label={t("photoBookEditor.strip.addPages")}>
      <ActionIcon
        className={classes.add}
        radius="xl"
        variant="default"
        aria-label={t("photoBookEditor.strip.addPages")}
        onClick={() => actions.addAfter(index)}
      >
        <IconPlus size={16} />
      </ActionIcon>
    </Tooltip>
  );
  return (
    <nav className={classes.strip} aria-label={t("photoBookEditor.strip.label")}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
          {spreads.map(spread => {
            const bounds = spreadBounds(spread, page.w);
            const width = (THUMB_HEIGHT * bounds.w) / page.h;
            const current = spread.index === selection.spread;
            return (
              <Fragment key={ids[spread.index]}>
                <StripThumb
                  id={ids[spread.index] ?? ""}
                  index={spread.index}
                  label={labelOf(spread.index)}
                  width={width}
                  current={current}
                  blocks={thumbBlocks(spread.index)}
                  actions={actions}
                />
                {current && spread.index < spreads.length - 1 && addButton(spread.index, "after")}
              </Fragment>
            );
          })}
        </SortableContext>
      </DndContext>
      {addButton(spreads.length - 1, "end")}
    </nav>
  );
}
