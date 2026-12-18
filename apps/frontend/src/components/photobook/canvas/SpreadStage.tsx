import type { CSSProperties, FocusEvent, ReactNode, RefObject } from "react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useBook } from "../editor/EditorContext";
import { selectItems } from "../editor/selection";
import { useBookView } from "../workspace/BookViewContext";
import classes from "./Canvas.module.css";
import type { DragStore } from "./dragStore";
import { ItemView } from "./ItemView";
import { DropOutline, PageGuides, SelectionOverlay } from "./Overlays";
import { RepositionLayer } from "./RepositionLayer";
import { sheetHeightPx, type Sheet } from "./sheet";
import { stageModel } from "./stageModel";
import { TextEditor } from "./TextEditor";
import { useMarquee } from "./useMarquee";
import { usePhotoDrop } from "./usePhotoDrop";
import { useStagePointer } from "./useStagePointer";

export type StageTouch = (event: PointerEvent, target: Element | null) => void;

type SpreadStageProps = Readonly<{
  sheet: Sheet;
  pxPerMm: number;
  store: DragStore;
  touch: boolean;
  touchRef: RefObject<StageTouch | null>;
}>;

export function SpreadStage({ sheet, pxPerMm, store, touch, touchRef }: SpreadStageProps): ReactNode {
  const editor = useBook();
  const view = useBookView();
  const stage = useRef<HTMLDivElement>(null);
  const { document, selection, photos } = editor;
  const model = useMemo(() => stageModel(document, sheet, pxPerMm), [document, sheet, pxPerMm]);
  const { t } = useTranslation();
  const pointer = useStagePointer(model, stage, store, touch);
  useEffect(() => {
    touchRef.current = pointer.onTouch;
  });
  const current = useRef(selection);
  useLayoutEffect(() => {
    current.current = selection;
  });
  const selectionNow = useCallback(() => current.current, []);
  const drop = usePhotoDrop(model, stage);
  useMarquee(model, stage, store);
  const width = sheet.windowW * pxPerMm;
  const size: CSSProperties = { width, height: sheetHeightPx(sheet, width) };
  const place = (left: number): CSSProperties => ({
    left: (left - sheet.windowX) * pxPerMm,
    width: sheet.pageW * pxPerMm,
    height: sheet.pageH * pxPerMm,
  });
  const papers = [
    { page: sheet.left, left: 0 },
    { page: sheet.right, left: sheet.pageW },
  ].flatMap(({ page, left }) => (page === null ? [] : [{ page, left }]));
  const selectedBoxes = model.items
    .filter(entry => selection.items.includes(entry.item.id) && entry.item.id !== selection.editing)
    .map(entry => ({ id: entry.item.id, box: entry.box, kind: entry.item.kind }));
  const editing = model.items.find(entry => entry.item.id === selection.editing);
  const reposition = model.items.find(entry => entry.item.id === selection.reposition);
  const photoOf = (photoId: string | null) => (photoId === null ? undefined : photos[photoId]);

  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    const element = event.target;
    const itemId = element.dataset.item;
    if (itemId === undefined || selection.items.includes(itemId) || !element.matches(":focus-visible")) return;
    editor.commands.select(selectItems(document, selection, [itemId]));
  };

  const target =
    papers.length === 2 && selection.items.length === 0 && view.tool === "select"
      ? papers.find(({ page }) => page.id === view.targetPage)
      : undefined;
  const showsFold = sheet.left !== null && sheet.right !== null && sheet.windowW > sheet.pageW;
  const foldStyle: CSSProperties = { left: (sheet.pageW - sheet.windowX) * pxPerMm };
  return (
    <div
      ref={stage}
      className={classes.stage}
      style={size}
      data-stage
      data-tool={view.tool}
      onPointerDown={pointer.onPointerDown}
      onDoubleClick={pointer.onDoubleClick}
      onFocus={onFocus}
      onDragOver={drop.onDragOver}
      onDragLeave={drop.onDragLeave}
      onDrop={drop.onDrop}
      role="group"
    >
      <div className={classes.trim}>
        {papers.map(({ page, left }) => {
          const paper: CSSProperties = { ...place(left), backgroundColor: page.background };
          return (
            <div key={page.id} className={classes.paperShadow} style={paper}>
              {page.items.length === 0 && (
                <span className={classes.emptyPage}>{t("photoBookEditor.canvas.emptyPage")}</span>
              )}
            </div>
          );
        })}
        {model.items.map(({ item, box }) => (
          <ItemView
            key={item.id}
            item={item}
            x={box.x}
            y={box.y}
            photo={item.kind === "photo" ? photoOf(item.photo_id) : undefined}
            pxPerMm={pxPerMm}
            windowX={sheet.windowX}
            selected={selection.items.includes(item.id)}
            editing={selection.editing === item.id}
            store={store}
          />
        ))}
        {showsFold && <div className={classes.fold} style={foldStyle} />}
      </div>
      {target !== undefined && <div className={classes.targetPage} style={place(target.left)} />}
      {view.guides && <PageGuides sheet={sheet} margin={document.margin} pxPerMm={pxPerMm} />}
      <SelectionOverlay
        boxes={selectedBoxes}
        windowX={sheet.windowX}
        pxPerMm={pxPerMm}
        store={store}
        handles={selection.editing === null && selection.reposition === null}
        large={touch}
        swapping={view.tool === "swap"}
      />
      {reposition?.item.kind === "photo" && (
        <RepositionLayer
          key={reposition.item.id}
          item={reposition.item}
          photo={photoOf(reposition.item.photo_id)}
          box={reposition.box}
          windowX={sheet.windowX}
          pxPerMm={pxPerMm}
          store={store}
        />
      )}
      {editing?.item.kind === "text" && (
        <TextEditor
          key={editing.item.id}
          item={editing.item}
          box={editing.box}
          windowX={sheet.windowX}
          pxPerMm={pxPerMm}
          selectionNow={selectionNow}
        />
      )}
      {drop.target !== null && <DropOutline target={drop.target} windowX={sheet.windowX} pxPerMm={pxPerMm} />}
    </div>
  );
}
