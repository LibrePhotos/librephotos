import { ActionIcon, Text, Tooltip } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFormatLocale } from "../../../hooks/useFormatLocale";
import { bookMeta } from "../../photobooks/bookSizes";
import topClasses from "../../videoeditor/topbar/TopBar.module.css";
import { BookCanvas } from "../canvas/BookCanvas";
import type { CanvasZoom } from "../canvas/zoom";
import { useBook } from "../editor/EditorContext";
import { DownloadPdf } from "../export/DownloadPdf";
import { BookPanel } from "../panels/BookPanel";
import { PageStrip } from "../strip/PageStrip";
import { SelectionToolbar } from "../toolbar/SelectionToolbar";
import { BookSaveState } from "./BookSaveState";
import { BookTitle } from "./BookTitle";
import { BookUndoRedo } from "./BookUndoRedo";
import { useBookView } from "./BookViewContext";
import { Footer } from "./Footer";
import { Rail } from "./Rail";
import classes from "./Workspace.module.css";

const CANVAS_PADDING = { x: 48, y: 44 };

export function DesktopLayout({ zoom, onClose }: Readonly<{ zoom: CanvasZoom; onClose: () => void }>): ReactNode {
  const { t } = useTranslation();
  const locale = useFormatLocale();
  const editor = useBook();
  const view = useBookView();
  const meta = bookMeta({ size: editor.document.size, page_count: editor.document.pages.length }, t, locale);
  return (
    <div className={classes.desktop}>
      <header className={topClasses.bar}>
        <Tooltip label={t("photoBookEditor.back")}>
          <ActionIcon variant="subtle" color="gray" size="lg" aria-label={t("photoBookEditor.back")} onClick={onClose}>
            <IconArrowLeft size={20} />
          </ActionIcon>
        </Tooltip>
        <BookTitle />
        <Text size="sm" c="dimmed" className={classes.meta}>
          {meta}
        </Text>
        <BookSaveState />
        <span className={topClasses.spacer} />
        <BookUndoRedo />
        <span className={topClasses.separator} />
        <DownloadPdf />
      </header>
      <div className={classes.body}>
        <Rail />
        {view.panel !== null && (
          <aside className={classes.panel} aria-label={t("photoBookEditor.panelLabel")}>
            <BookPanel id={view.panel} />
          </aside>
        )}
        <main className={classes.main}>
          <div className={classes.toolbar}>
            <SelectionToolbar />
          </div>
          <BookCanvas shows={{ kind: "spread" }} zoom={zoom} padding={CANVAS_PADDING} />
          <PageStrip />
          <Footer zoom={zoom} />
        </main>
      </div>
    </div>
  );
}
