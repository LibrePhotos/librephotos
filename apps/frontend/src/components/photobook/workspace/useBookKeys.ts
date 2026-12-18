import type { PhotoBookItem } from "@librephotos/api-client";
import { useEffect, useRef } from "react";
import { keyBelongsToControl, releaseFocus, typing } from "../../videoeditor/editor/keyTargets";
import { bookMeasure } from "../canvas/measure";
import type { CanvasZoom } from "../canvas/zoom";
import { addTextItem, duplicateItems, moveItems, removeItems, resizeItem } from "../document/items";
import { findItem } from "../document/query";
import { fitTextHeight } from "../document/textFit";
import {
  editTextSelection,
  repositionSelection,
  selectItems,
  showSpread,
  type BookSelection,
} from "../editor/selection";
import type { BookEditorModel } from "../editor/useBookEditor";
import { spreadPages } from "../layout/spreads";
import { newTextSpot } from "../panels/textSpot";
import { bookKeyAction, type BookKeyAction } from "./bookKeys";
import type { BookView } from "./BookViewContext";
import { copiedItems, pastedPhotoIds, pasteItems } from "./clipboard";

type KeyContext = Readonly<{ editor: BookEditorModel; view: BookView; zoom: CanvasZoom }>;

let clipboard: readonly PhotoBookItem[] = [];

const leaveModes = (selection: BookSelection): BookSelection => ({ ...selection, editing: null, reposition: null });

function changeSelected({ editor }: KeyContext, action: BookKeyAction): void {
  const ids = editor.selection.items;
  if (action.kind === "nudge") editor.commands.change(document => moveItems(document, ids, action.dx, action.dy));
  if (action.kind === "grow") {
    editor.commands.change(document =>
      ids.reduce((current, id) => {
        const found = findItem(current, id);
        if (found === null) return current;
        const { x, y, w, h } = found.item;
        const resized = resizeItem(current, id, { x, y, w: w + action.dw, h: h + action.dh });
        return found.item.kind === "text" ? fitTextHeight(resized, id, bookMeasure()) : resized;
      }, document)
    );
  }
}

function escape({ editor, view }: KeyContext): void {
  const selection = editor.selection;
  if (view.tool !== "select") return view.setTool("select");
  if (selection.editing !== null || selection.reposition !== null) return editor.commands.select(leaveModes(selection));
  if (selection.items.length > 0) editor.commands.select({ ...selection, items: [] });
}

function enter({ editor }: KeyContext): void {
  const selection = editor.selection;
  if (selection.reposition !== null) return editor.commands.select(leaveModes(selection));
  const first = selection.items[0];
  if (first === undefined || selection.items.length > 1) return;
  const item = findItem(editor.document, first)?.item;
  if (item?.kind === "text") editor.commands.select(editTextSelection(selection, first));
  if (item?.kind === "photo" && item.photo_id !== null) editor.commands.select(repositionSelection(selection, first));
}

function clipboardAction(context: KeyContext, kind: "copy" | "paste" | "duplicate" | "selectAll"): void {
  const { editor, view } = context;
  const { document, selection } = editor;
  if (kind === "copy") clipboard = copiedItems(document, selection.items);
  if (kind === "paste") {
    const result = pasteItems(document, view.targetPage, clipboard);
    if (result.ids.length > 0) {
      clipboard = result.pasted;
      void editor.addPhotos(pastedPhotoIds(result.pasted));
      editor.commands.change(() => result.document, selectItems(result.document, selection, result.ids));
    }
  }
  if (kind === "duplicate" && selection.items.length > 0) {
    const result = duplicateItems(document, selection.items);
    editor.commands.change(() => result.document, selectItems(result.document, selection, result.ids));
  }
  if (kind === "selectAll") {
    const spread = editor.spreads[selection.spread];
    const ids = spread === undefined ? [] : spreadPages(spread).flatMap(({ page }) => page.items.map(item => item.id));
    editor.commands.select({ ...leaveModes(selection), items: ids });
  }
}

const KEY_TEXT_PT = 24;

function addText({ editor, view }: KeyContext): void {
  const spot = newTextSpot(editor.document, view.targetPage, KEY_TEXT_PT);
  const result = addTextItem(editor.document, view.targetPage, { ...spot, size: KEY_TEXT_PT, text: "" });
  const id = result.ids[0];
  if (id === undefined) return;
  const fitted = fitTextHeight(result.document, id, bookMeasure());
  editor.commands.change(() => fitted, editTextSelection(selectItems(fitted, editor.selection, [id]), id));
}

function run(context: KeyContext, action: BookKeyAction): void {
  const { editor, view, zoom } = context;
  const selection = editor.selection;
  switch (action.kind) {
    case "undo":
      return view.undo();
    case "redo":
      return view.redo();
    case "delete":
      if (selection.items.length > 0) {
        editor.commands.change(document => removeItems(document, selection.items), {
          ...leaveModes(selection),
          items: [],
        });
      }
      return;
    case "spread": {
      const next = Math.min(editor.spreads.length - 1, Math.max(0, selection.spread + action.step));
      return editor.commands.select(showSpread(selection, next));
    }
    case "nudge":
    case "grow":
      return changeSelected(context, action);
    case "escape":
      return escape(context);
    case "enter":
      return enter(context);
    case "addText":
      return addText(context);
    case "guides":
      return view.setGuides(!view.guides);
    case "zoomIn":
      return zoom.zoomIn();
    case "zoomOut":
      return zoom.zoomOut();
    case "fit":
      return zoom.fit();
    case "copy":
    case "paste":
    case "duplicate":
    case "selectAll":
      return clipboardAction(context, action.kind);
  }
}

export function useBookKeys(context: KeyContext, enabled: boolean): void {
  const latest = useRef(context);
  useEffect(() => {
    latest.current = context;
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || typing(event.target) || keyBelongsToControl(event)) return;
      const current = latest.current;
      const action = bookKeyAction(event, current.editor.selection.items.length > 0);
      if (action === null) return;
      if (action.kind === "copy" && current.editor.selection.items.length === 0) return;
      event.preventDefault();
      releaseFocus(event.target);
      run(current, action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
