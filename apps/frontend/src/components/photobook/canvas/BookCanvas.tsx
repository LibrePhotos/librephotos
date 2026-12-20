import { useElementSize, useMergedRef } from "@mantine/hooks";
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useBook } from "../editor/EditorContext";
import { useBookView } from "../workspace/BookViewContext";
import classes from "./BookCanvas.module.css";
import { createDragStore } from "./dragStore";
import { pageSheet, spreadSheet, type Sheet } from "./sheet";
import { SpreadStage, type StageTouch } from "./SpreadStage";
import { useRepositionCommit } from "./useModeCommit";
import { useViewportPan } from "./useViewportPan";
import { fitPxPerMm, type CanvasZoom } from "./zoom";

type CanvasShows = Readonly<{ kind: "spread" } | { kind: "page"; pageId: string }>;

type BookCanvasProps = Readonly<{
  shows: CanvasShows;
  zoom: CanvasZoom;
  touch?: boolean;
  padding: Readonly<{ x: number; y: number }>;
  onSwipe?: (step: 1 | -1) => void;
  children?: ReactNode;
}>;

function pageLabel(index: number, t: ReturnType<typeof useTranslation>["t"]): string {
  return index === 0 ? t("photoBookEditor.cover") : t("photoBookEditor.page", { number: index });
}

function useSheet(shows: CanvasShows): Sheet | null {
  const { document, selection } = useBook();
  const raw = shows.kind === "page" ? pageSheet(document, shows.pageId) : spreadSheet(document, selection.spread);
  const missing = raw === null;
  const left = raw?.left ?? null;
  const right = raw?.right ?? null;
  const pageW = raw?.pageW ?? 0;
  const pageH = raw?.pageH ?? 0;
  const windowX = raw?.windowX ?? 0;
  const windowW = raw?.windowW ?? 0;
  return useMemo(
    () => (missing ? null : { left, right, pageW, pageH, windowX, windowW }),
    [missing, left, right, pageW, pageH, windowX, windowW]
  );
}

export function BookCanvas({ shows, zoom, touch = false, padding, onSwipe, children }: BookCanvasProps): ReactNode {
  const { t } = useTranslation();
  const { document, selection, commands } = useBook();
  const view = useBookView();
  const store = useMemo(createDragStore, []);
  const sheet = useSheet(shows);
  const { ref: sized, width, height } = useElementSize<HTMLDivElement>();
  const element = useRef<HTMLDivElement>(null);
  const viewport = useMergedRef(sized, element);
  const clear = () => {
    if (view.tool !== "select") view.setTool("select");
    if (selection.items.length > 0 || selection.editing !== null || selection.reposition !== null) {
      commands.select({ spread: selection.spread, items: [], editing: null, reposition: null });
    }
  };
  const stageTouch = useRef<StageTouch | null>(null);
  const onStage: StageTouch = (event, target) => stageTouch.current?.(event, target);
  useViewportPan(element, zoom, touch ? { onSwipe, onTap: clear, onStage } : undefined);
  useRepositionCommit(store);
  const fit = sheet === null ? 1 : fitPxPerMm({ width, height }, sheet, padding);
  const { setFitPx } = zoom;
  useEffect(() => setFitPx(fit), [fit, setFitPx]);
  if (sheet === null) return <div ref={viewport} className={classes.viewport} />;
  const pxPerMm = fit * zoom.zoom;
  const area: CSSProperties = { padding: `${padding.y}px ${padding.x}px` };
  const labelWidth: CSSProperties = { width: sheet.windowW * pxPerMm };
  const indexOf = (pageId: string | undefined) => document.pages.findIndex(page => page.id === pageId);
  const shownPages = [
    sheet.windowX < sheet.pageW ? sheet.left : null,
    sheet.windowX + sheet.windowW > sheet.pageW ? sheet.right : null,
  ];
  const marksTarget = shownPages.every(page => page !== null) && selection.items.length === 0;
  return (
    <div
      ref={viewport}
      className={classes.viewport}
      data-zoomed={zoom.zoom > 1 || undefined}
      data-touch={touch || undefined}
      data-viewport
      onPointerDown={event => {
        if (event.button !== 0 || !(event.target instanceof Element)) return;
        if (touch && event.pointerType === "touch") return;
        if (event.target.closest("[data-stage], [data-floating]") !== null) return;
        clear();
      }}
    >
      <div className={classes.area} style={area}>
        <div className={classes.column}>
          <div className={classes.labels} style={labelWidth} aria-hidden>
            {shownPages.map((page, slot) => (
              <span
                key={page?.id ?? `empty-${slot}`}
                className={classes.label}
                data-target={(marksTarget && page?.id === view.targetPage) || undefined}
              >
                {page === null ? "" : pageLabel(indexOf(page.id), t)}
              </span>
            ))}
          </div>
          <SpreadStage sheet={sheet} pxPerMm={pxPerMm} store={store} touch={touch} touchRef={stageTouch} />
        </div>
      </div>
      {view.tool !== "select" && (
        <div className={classes.hint} role="status">
          {view.tool === "swap" ? t("photoBookEditor.canvas.swapHint") : t("photoBookEditor.canvas.replaceHint")}
        </div>
      )}
      {children}
    </div>
  );
}
