import { ColorInput, Tooltip, UnstyledButton } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import type { CSSProperties } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PHOTO_BOOK_BACKGROUNDS } from "../../../theme/palette";
import { Segmented } from "../../common/Segmented";
import { findPage } from "../document/edit";
import { setBackground } from "../document/pages";
import { useBook } from "../editor/EditorContext";
import { activePage } from "../toolbar/selected";
import { useBookView } from "../workspace/BookViewContext";
import { PanelFrame, SectionLabel } from "./PanelFrame";
import classes from "./Panels.module.css";

type Scope = "page" | "all";

const B = PHOTO_BOOK_BACKGROUNDS;
const SWATCHES = [
  { key: "photoBookEditor.panels.white", colour: B.white, dark: false },
  { key: "photoBookEditor.panels.paper", colour: B.paper, dark: false },
  { key: "photoBookEditor.panels.grey", colour: B.grey, dark: false },
  { key: "photoBookEditor.panels.sand", colour: B.sand, dark: false },
  { key: "photoBookEditor.panels.blue", colour: B.blue, dark: false },
  { key: "photoBookEditor.panels.sage", colour: B.sage, dark: false },
  { key: "photoBookEditor.panels.charcoal", colour: B.charcoal, dark: true },
  { key: "photoBookEditor.panels.black", colour: B.black, dark: true },
] as const;

const HEX = /^#[0-9a-f]{6}$/;

export function BackgroundPanel() {
  const { t } = useTranslation();
  const editor = useBook();
  const view = useBookView();
  const [scope, setScope] = useState<Scope>("page");
  const pageId = activePage(editor.document, editor.selection, view.targetPage);
  const current =
    (pageId === null ? undefined : findPage(editor.document, pageId))?.background ?? PHOTO_BOOK_BACKGROUNDS.white;
  const apply = (colour: string) => {
    const value = colour.toLowerCase();
    if (!HEX.test(value)) return;
    editor.commands.change(document =>
      setBackground(document, scope === "all" || pageId === null ? "all" : [pageId], value)
    );
  };
  return (
    <PanelFrame title={t("photoBookEditor.panels.background")}>
      <div className={classes.stack}>
        <div className={classes.segments}>
          <Segmented<Scope>
            value={scope}
            aria-label={t("photoBookEditor.panels.applyTo")}
            onChange={setScope}
            segments={[
              { value: "page", label: t("photoBookEditor.panels.thisPage") },
              { value: "all", label: t("photoBookEditor.panels.allPages") },
            ]}
          />
        </div>
        <div className={classes.swatches}>
          {SWATCHES.map(swatch => {
            const look: CSSProperties = { background: swatch.colour };
            const chosen = current === swatch.colour;
            return (
              <Tooltip key={swatch.key} label={t(swatch.key)} position="bottom">
                <UnstyledButton
                  className={classes.swatch}
                  style={look}
                  aria-label={t(swatch.key)}
                  aria-pressed={chosen}
                  data-dark={swatch.dark || undefined}
                  onClick={() => apply(swatch.colour)}
                >
                  {chosen && <IconCheck size={18} stroke={3} />}
                </UnstyledButton>
              </Tooltip>
            );
          })}
        </div>
        <SectionLabel>{t("photoBookEditor.panels.custom")}</SectionLabel>
        <ColorInput
          format="hex"
          value={current}
          aria-label={t("photoBookEditor.panels.custom")}
          onChangeEnd={apply}
          onKeyDown={event => event.stopPropagation()}
          withEyeDropper={false}
        />
      </div>
    </PanelFrame>
  );
}
