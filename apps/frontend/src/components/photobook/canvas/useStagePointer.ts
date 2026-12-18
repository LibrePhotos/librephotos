import {
  useEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { swapPhotos } from "../document/photos";
import { useBook } from "../editor/EditorContext";
import { editTextSelection, repositionSelection, selectItems, type BookSelection } from "../editor/selection";
import { useBookView } from "../workspace/BookViewContext";
import type { DragStore } from "./dragStore";
import { followPointer } from "./followPointer";
import { HANDLES, unionBox, type Handle } from "./geometry";
import { moveGesture, resizeGesture, type Gesture } from "./gestures";
import { isPinching } from "./pinch";
import { boxesExcept, entryOf, pageAt, pointIn, type StageModel } from "./stageModel";
import { isTap, itemUnderTouch, touchPlan, touchStartOf } from "./touchPan";

const DRAG_THRESHOLD_PX = 3;
const SNAP_PX = 6;

const isHandle = (value: string | undefined): value is Handle => HANDLES.some(handle => handle === value);

function targetOf(target: EventTarget | null) {
  const element = target instanceof Element ? target : null;
  const handle = element?.closest<HTMLElement>("[data-handle]")?.dataset.handle;
  const itemId = element?.closest<HTMLElement>("[data-item]")?.dataset.item ?? null;
  const plus = (element?.closest("[data-empty-plus]") ?? null) !== null;
  return { handle: isHandle(handle) ? handle : null, itemId, plus };
}

export function useStagePointer(
  model: StageModel,
  stage: RefObject<HTMLDivElement | null>,
  store: DragStore,
  touch: boolean
) {
  const editor = useBook();
  const view = useBookView();
  const latest = useRef({ editor, view, model });
  useEffect(() => {
    latest.current = { editor, view, model };
  });

  const snapContext = (ids: readonly string[]) => ({
    others: boxesExcept(latest.current.model, ids),
    page: { w: latest.current.model.sheet.pageW, h: latest.current.model.sheet.pageH },
    margin: latest.current.model.margin,
    tolerance: SNAP_PX / latest.current.model.pxPerMm,
  });

  const track = (event: PointerEvent, element: Element, gesture: Gesture) => {
    const startX = event.clientX;
    const startY = event.clientY;
    const pointer = event.pointerId;
    let moving = false;
    const stop = followPointer(event, {
      move: move => {
        const dxPx = move.clientX - startX;
        const dyPx = move.clientY - startY;
        if (!moving && Math.hypot(dxPx, dyPx) < DRAG_THRESHOLD_PX) return;
        if (!moving && element.isConnected) element.setPointerCapture(pointer);
        moving = true;
        const px = latest.current.model.pxPerMm;
        gesture.move(dxPx / px, dyPx / px, { free: move.altKey, keepRatio: move.shiftKey });
      },
      up: () => {
        window.removeEventListener("keydown", onKey, true);
        gesture.finish();
      },
      stopped: () => {
        window.removeEventListener("keydown", onKey, true);
        gesture.cancel();
      },
    });
    const onKey = (key: KeyboardEvent) => {
      if (key.key !== "Escape") return;
      key.preventDefault();
      key.stopPropagation();
      stop();
    };
    window.addEventListener("keydown", onKey, true);
  };

  const startMove = (event: PointerEvent, element: Element, selection: BookSelection) => {
    const ids = selection.items;
    const boxes = ids.flatMap(id => entryOf(latest.current.model, id)?.box ?? []);
    const start = unionBox(boxes);
    if (start === null) return;
    track(event, element, moveGesture(editor.commands, store, ids, start, snapContext(ids)));
  };

  const startResize = (event: PointerEvent, element: Element, itemId: string, handle: Handle) => {
    const entry = entryOf(latest.current.model, itemId);
    if (entry === null) return;
    const target = {
      id: itemId,
      kind: entry.item.kind,
      side: entry.side,
      box: entry.box,
      pageW: latest.current.model.sheet.pageW,
    };
    track(event, element, resizeGesture(editor.commands, store, target, handle, snapContext([itemId])));
  };

  const pick = (itemId: string, plus: boolean, toggle: boolean): BookSelection | null => {
    const { editor: book, view: bookView, model: current } = latest.current;
    const selection = book.selection;
    const entry = entryOf(current, itemId);
    const selectedPhoto = selection.items.length === 1 ? entryOf(current, selection.items[0] ?? "") : null;
    if (bookView.tool === "swap" && entry?.item.kind === "photo" && selectedPhoto?.item.kind === "photo") {
      book.commands.change(document => swapPhotos(document, selectedPhoto.item.id, itemId));
      bookView.setTool("select");
      return null;
    }
    if (toggle) {
      book.commands.select(selectItems(book.document, selection, [itemId], "toggle"));
      return null;
    }
    const next = selection.items.includes(itemId) ? selection : selectItems(book.document, selection, [itemId]);
    if (next !== selection) book.commands.select(next);
    if (!plus) return next;
    bookView.openPanel("photos");
    return null;
  };

  const onTouch = (event: PointerEvent, target: Element | null) => {
    const element = stage.current;
    if (isPinching() || element === null) return;
    const { editor: book, view: bookView, model: current } = latest.current;
    const page = pageAt(current, pointIn(current, element, event.clientX, event.clientY));
    if (page !== null) bookView.setTargetPage(page.pageId);
    const { handle, plus } = targetOf(target);
    const selection = book.selection;
    const only = selection.items.length === 1 ? selection.items[0] : undefined;
    if (handle !== null && only !== undefined) return startResize(event, element, only, handle);
    const touched = itemUnderTouch(target, event.clientX, event.clientY);
    if (touched === null || touched.id === selection.editing) return;
    const plan = touchPlan(touchStartOf(target, event.clientX, event.clientY, false, false));
    if (plan.drag === "item") {
      const next = pick(touched.id, plus, false);
      if (next !== null) startMove(event, element, next);
      return;
    }
    if (plan.tap !== "select") return;
    const startX = event.clientX;
    const startY = event.clientY;
    followPointer(event, {
      up: up => {
        if (isTap(up.clientX - startX, up.clientY - startY)) pick(touched.id, plus, false);
      },
    });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || stage.current === null) return;
    if (touch && event.pointerType === "touch") return;
    const { editor: book, view: bookView, model: current } = latest.current;
    const selection = book.selection;
    const page = pageAt(current, pointIn(current, stage.current, event.clientX, event.clientY));
    if (page !== null) bookView.setTargetPage(page.pageId);
    const { handle, itemId, plus } = targetOf(event.target);
    const native = event.nativeEvent;
    const element = event.currentTarget;
    if (handle !== null && selection.items.length === 1 && selection.items[0] !== undefined) {
      event.preventDefault();
      startResize(native, element, selection.items[0], handle);
      return;
    }
    if (itemId === null) {
      if (selection.items.length > 0 || selection.editing !== null || selection.reposition !== null) {
        book.commands.select({ spread: selection.spread, items: [], editing: null, reposition: null });
      }
      if (bookView.tool !== "select") bookView.setTool("select");
      return;
    }
    if (itemId === selection.editing) return;
    if (bookView.tool === "swap") event.preventDefault();
    const next = pick(itemId, plus, event.shiftKey);
    if (next !== null) startMove(native, element, next);
  };

  const onDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const element = event.target instanceof Element ? event.target : null;
    const itemId = element?.closest<HTMLElement>("[data-item]")?.dataset.item;
    if (itemId === undefined) return;
    const { editor: book, model: current } = latest.current;
    const entry = entryOf(current, itemId);
    if (entry === null) return;
    if (entry.item.kind === "text") book.commands.select(editTextSelection(book.selection, itemId));
    else if (entry.item.photo_id !== null) book.commands.select(repositionSelection(book.selection, itemId));
  };

  return { onPointerDown, onDoubleClick, onTouch };
}
