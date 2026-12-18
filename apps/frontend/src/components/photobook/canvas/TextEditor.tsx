import type { PhotoBookTextItem } from "@librephotos/api-client";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { editText, removeItems } from "../document/items";
import { fitTextHeight } from "../document/textFit";
import { useBook } from "../editor/EditorContext";
import { editTextSelection } from "../editor/selection";
import type { Box } from "../layout/sizes";
import { cssFont } from "../text/fonts";
import { layoutText } from "../text/layout";
import classes from "./Canvas.module.css";
import { bookMeasure } from "./measure";

type TextEditorProps = Readonly<{ item: PhotoBookTextItem; box: Box; windowX: number; pxPerMm: number }>;

export function TextEditor({ item, box, windowX, pxPerMm }: TextEditorProps): ReactNode {
  const { t } = useTranslation();
  const editor = useBook();
  const [draft, setDraft] = useState(item.text);
  const latest = useRef({ draft, editor });
  useEffect(() => {
    latest.current = { draft, editor };
  });
  const itemId = item.id;
  useEffect(
    () => () => {
      const { draft: text, editor: book } = latest.current;
      if (text.trim() === "") {
        book.commands.change(document => removeItems(document, [itemId]));
        return;
      }
      book.commands.change(document => {
        const edited = editText(document, itemId, { text });
        return edited === document ? document : fitTextHeight(edited, itemId, bookMeasure());
      });
    },
    [itemId]
  );
  const layout = useMemo(() => layoutText({ ...item, text: draft }, bookMeasure()), [item, draft]);
  const style: CSSProperties = {
    left: (box.x - windowX) * pxPerMm,
    top: box.y * pxPerMm,
    width: box.w * pxPerMm,
    height: Math.max(layout.height, layout.lineHeight) * pxPerMm,
    font: cssFont(item, layout.fontSize * pxPerMm),
    lineHeight: `${layout.lineHeight * pxPerMm}px`,
    color: item.colour,
    textAlign: item.align,
    direction: layout.direction,
  };
  return (
    <textarea
      className={classes.textEditor}
      style={style}
      value={draft}
      maxLength={2000}
      aria-label={t("photoBookEditor.canvas.editText")}
      autoFocus
      spellCheck
      onChange={event => setDraft(event.currentTarget.value)}
      onFocus={event => event.currentTarget.setSelectionRange(draft.length, draft.length)}
      onPointerDown={event => event.stopPropagation()}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          editor.commands.select(editTextSelection(editor.selection, null));
        }
      }}
    />
  );
}
