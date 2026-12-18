import type { PhotoBookTextItem } from "@librephotos/api-client";
import { Button, UnstyledButton } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import type { ParseKeys } from "i18next";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { addTextItem } from "../document/items";
import { fitTextHeight } from "../document/textFit";
import { useBook } from "../editor/EditorContext";
import { editTextSelection, selectItems } from "../editor/selection";
import { sharedMeasure } from "../text/draw";
import { cssFont, loadBookFonts } from "../text/fonts";
import { activePage } from "../toolbar/selected";
import { useBookView } from "../workspace/BookViewContext";
import { PanelFrame } from "./PanelFrame";
import classes from "./Panels.module.css";

type Preset = Readonly<{
  label: ParseKeys;
  look: Pick<PhotoBookTextItem, "font" | "size" | "bold" | "italic">;
  previewPx: number;
}>;

const PRESETS: readonly Preset[] = [
  {
    label: "photoBookEditor.panels.heading",
    look: { font: "serif", size: 28, bold: true, italic: false },
    previewPx: 26,
  },
  {
    label: "photoBookEditor.panels.subheading",
    look: { font: "sans", size: 16, bold: true, italic: false },
    previewPx: 18,
  },
  { label: "photoBookEditor.panels.body", look: { font: "sans", size: 11, bold: false, italic: false }, previewPx: 14 },
];

const BODY = PRESETS[2]?.look ?? { font: "sans", size: 11, bold: false, italic: false };

function useAddText() {
  const editor = useBook();
  const view = useBookView();
  return async (text: string, look: Preset["look"]) => {
    const pageId = activePage(editor.document, editor.selection, view.targetPage);
    if (pageId === null) return;
    await loadBookFonts([{ ...look, text }]);
    const added = addTextItem(editor.document, pageId, { ...look, text });
    const id = added.ids[0];
    if (id === undefined) return;
    const document = fitTextHeight(added.document, id, sharedMeasure());
    editor.commands.change(() => document, editTextSelection(selectItems(document, editor.selection, [id]), id));
    if (view.layout === "phone") view.openPanel(null);
  };
}

export function TextPanel() {
  const { t } = useTranslation();
  const add = useAddText();
  return (
    <PanelFrame title={t("photoBookEditor.panels.text")}>
      <div className={classes.stack}>
        <Button
          fullWidth
          radius="xl"
          leftSection={<IconPlus size={16} />}
          onClick={() => void add(t("photoBookEditor.panels.newText"), BODY)}
        >
          {t("photoBookEditor.panels.addText")}
        </Button>
        {PRESETS.map(preset => {
          const face: CSSProperties = { font: cssFont(preset.look, preset.previewPx) };
          return (
            <UnstyledButton
              key={preset.label}
              className={classes.preset}
              onClick={() => void add(t(preset.label), preset.look)}
            >
              <span style={face}>{t(preset.label)}</span>
            </UnstyledButton>
          );
        })}
      </div>
    </PanelFrame>
  );
}
