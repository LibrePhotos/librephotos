import { ActionIcon, Text } from "@mantine/core";
import {
  IconArrowLeft,
  IconBook,
  IconChevronLeft,
  IconChevronRight,
  IconZoomIn,
  IconZoomOut,
} from "@tabler/icons-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../../common/DisabledReason";
import { BookCanvas } from "../canvas/BookCanvas";
import type { CanvasZoom } from "../canvas/zoom";
import { useBook } from "../editor/EditorContext";
import { DownloadPdf } from "../export/DownloadPdf";
import { PhoneStrip } from "../strip/PhoneStrip";
import { BookTitle } from "./BookTitle";
import { BookUndoRedo } from "./BookUndoRedo";
import { useBookView } from "./BookViewContext";
import { FloatingToolbar } from "./FloatingToolbar";
import { PanelSheet, PhoneTabs } from "./PhoneTabs";
import { usePhonePage } from "./usePhonePage";
import classes from "./Workspace.module.css";

const PHONE_PADDING = { x: 14, y: 36 };
const LANDSCAPE_PADDING = { x: 24, y: 28 };

type PhoneLayoutProps = Readonly<{ zoom: CanvasZoom; onClose: () => void; landscape: boolean }>;

export function PhoneLayout({ zoom, onClose, landscape }: PhoneLayoutProps): ReactNode {
  const { t } = useTranslation();
  const editor = useBook();
  const view = useBookView();
  const [both, setBoth] = useState(false);
  const pager = usePhonePage();
  const last = editor.document.pages.length - 1;
  const shows = both ? ({ kind: "spread" } as const) : ({ kind: "page", pageId: pager.pageId } as const);
  return (
    <div className={classes.phone} data-landscape={landscape || undefined}>
      <header className={classes.phoneBar}>
        <ActionIcon variant="subtle" color="gray" size="xl" aria-label={t("photoBookEditor.back")} onClick={onClose}>
          <IconArrowLeft size={22} />
        </ActionIcon>
        <div className={classes.phoneTitle}>
          <BookTitle />
        </div>
        <BookUndoRedo size="xl" />
        <DownloadPdf compact />
      </header>
      <div className={classes.phoneMiddle}>
        {landscape && <PhoneTabs vertical />}
        <div className={classes.phoneCanvas}>
          <BookCanvas
            shows={shows}
            zoom={zoom}
            touch
            padding={landscape ? LANDSCAPE_PADDING : PHONE_PADDING}
            onSwipe={step => pager.go(both ? pager.index + 2 * step : pager.index + step)}
          >
            <FloatingToolbar />
          </BookCanvas>
          <div className={classes.pager}>
            <DisabledReason reason={pager.index === 0 ? t("photoBookEditor.atCover") : null}>
              <ActionIcon
                variant="subtle"
                color="gray"
                size="xl"
                aria-label={t("photoBookEditor.previousPage")}
                onClick={() => pager.go(pager.index - 1)}
              >
                <IconChevronLeft size={20} />
              </ActionIcon>
            </DisabledReason>
            <Text size="md" className={classes.pagerText}>
              {pager.index === 0
                ? t("photoBookEditor.cover")
                : t("photoBookEditor.pageOf", { number: pager.index, count: last + 1 })}
            </Text>
            <DisabledReason reason={pager.index >= last ? t("photoBookEditor.atLastPage") : null}>
              <ActionIcon
                variant="subtle"
                color="gray"
                size="xl"
                aria-label={t("photoBookEditor.nextPage")}
                onClick={() => pager.go(pager.index + 1)}
              >
                <IconChevronRight size={20} />
              </ActionIcon>
            </DisabledReason>
            <ActionIcon
              variant={both ? "light" : "subtle"}
              color="gray"
              size="xl"
              aria-label={t("photoBookEditor.bothPages")}
              aria-pressed={both}
              onClick={() => setBoth(current => !current)}
            >
              <IconBook size={20} />
            </ActionIcon>
            <ActionIcon
              variant="subtle"
              color="gray"
              size="xl"
              aria-label={zoom.zoom > 1 ? t("photoBookEditor.fit") : t("photoBookEditor.zoomIn")}
              onClick={zoom.zoom > 1 ? zoom.fit : () => zoom.setZoom(2)}
            >
              {zoom.zoom > 1 ? <IconZoomOut size={20} /> : <IconZoomIn size={20} />}
            </ActionIcon>
          </div>
        </div>
        {view.panel !== null && <PanelSheet panel={view.panel} />}
      </div>
      {!landscape && <PhoneStrip current={pager.index} onPick={pager.go} />}
      {!landscape && <PhoneTabs />}
    </div>
  );
}
