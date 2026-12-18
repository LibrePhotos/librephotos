import type { PhotoBookTextItem } from "@librephotos/api-client";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useBook } from "../editor/EditorContext";
import { editTextSelection } from "../editor/selection";
import type { Box } from "../layout/sizes";
import { cssFont } from "../text/fonts";
import { layoutText } from "../text/layout";
import { useBookView } from "../workspace/BookViewContext";
import classes from "./Canvas.module.css";
import { TextFace } from "./ItemFace";
import { bookMeasure } from "./measure";
import { textDraftChange, textDraftDirty } from "./textDraft";

type TextEditorProps = Readonly<{ item: PhotoBookTextItem; box: Box; windowX: number; pxPerMm: number }>;

export function TextEditor({ item, box, windowX, pxPerMm }: TextEditorProps): ReactNode {
  const { t } = useTranslation();
  const editor = useBook();
  const { registerDraft } = useBookView();
  const [draft, setDraft] = useState(item.text);
  const [seen, setSeen] = useState(item.text);
  if (seen !== item.text) {
    setSeen(item.text);
    setDraft(item.text);
  }
  const latest = useRef({ draft, editor, stored: item.text });
  useEffect(() => {
    latest.current = { draft, editor, stored: item.text };
  });
  const itemId = item.id;
  useEffect(() => {
    const commit = (select: boolean) => {
      const { draft: text, editor: book, stored } = latest.current;
      const change = textDraftChange(itemId, text, stored, true);
      if (change === null) return;
      latest.current = { ...latest.current, stored: text };
      book.commands.change(change, select ? editTextSelection(book.selection, null) : undefined);
    };
    const unregister = registerDraft({
      dirty: () => textDraftDirty(latest.current.draft, latest.current.stored),
      settle: () => {
        commit(true);
        const book = latest.current.editor;
        if (book.selection.editing === itemId) book.commands.select(editTextSelection(book.selection, null));
      },
    });
    return () => {
      unregister();
      commit(false);
    };
  }, [itemId, registerDraft]);
  const layout = useMemo(() => layoutText({ ...item, text: draft }, bookMeasure()), [item, draft]);
  const place: CSSProperties = {
    left: (box.x - windowX) * pxPerMm,
    top: box.y * pxPerMm,
    width: box.w * pxPerMm,
    height: Math.max(layout.height, layout.lineHeight) * pxPerMm,
  };
  const style: CSSProperties & Record<"--book-text-colour", string> = {
    font: cssFont(item, layout.fontSize * pxPerMm),
    lineHeight: `${layout.lineHeight * pxPerMm}px`,
    textAlign: item.align,
    direction: layout.direction,
    "--book-text-colour": item.colour,
  };
  const shown = useMemo(() => ({ ...item, text: draft }), [item, draft]);
  const commitOnBlur = () => {
    const change = textDraftChange(itemId, draft, item.text, false);
    if (change === null) return;
    latest.current = { ...latest.current, stored: draft };
    editor.commands.change(change);
  };
  return (
    <div className={classes.textEditing} style={place}>
      <TextFace item={shown} pxPerMm={pxPerMm} />
      <textarea
        className={classes.textEditor}
        style={style}
        value={draft}
        maxLength={2000}
        placeholder={t("photoBookEditor.canvas.textPlaceholder")}
        aria-label={t("photoBookEditor.canvas.editText")}
        autoFocus
        spellCheck
        onChange={event => setDraft(event.currentTarget.value)}
        onFocus={event => event.currentTarget.setSelectionRange(draft.length, draft.length)}
        onBlur={commitOnBlur}
        onPointerDown={event => event.stopPropagation()}
        onKeyDown={event => {
          event.stopPropagation();
          if (event.key === "Escape") {
            event.preventDefault();
            editor.commands.select(editTextSelection(editor.selection, null));
          }
        }}
      />
    </div>
  );
}
