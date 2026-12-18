import { MOVIE_FRAME_SIZES } from "@librephotos/api-client";
import { IconPhotoOff } from "@tabler/icons-react";
import { useEffect, useRef, type CSSProperties, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { titlesAt } from "../document/timeline";
import { useEditor } from "../editor/EditorContext";
import { sizeCanvas } from "../shared/useCanvas";
import { drawTitle, titleMeasure } from "../titles/drawTitle";
import { titleAtPoint } from "../titles/layout";
import { useContentBox } from "./useContentBox";
import { useMissingAtPlayhead } from "./useMissingAtPlayhead";
import classes from "./Viewer.module.css";

export function Stage({ className }: Readonly<{ className?: string }>) {
  const editor = useEditor();
  const { engine, document, timeline } = editor;
  const area = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const size = useContentBox(area);
  const missing = useMissingAtPlayhead();
  const { t } = useTranslation();
  const [frameWidth, frameHeight] = MOVIE_FRAME_SIZES[document.aspect];
  const scale = Math.min(size.width / frameWidth, size.height / frameHeight);
  const width = Math.max(0, Math.floor(frameWidth * scale));
  const height = Math.max(0, Math.floor(frameHeight * scale));

  useEffect(() => {
    const element = box.current;
    if (element === null) return;
    engine.attach(element);
    return () => engine.detach();
  }, [engine]);

  useEffect(() => {
    const canvas = overlay.current;
    if (canvas === null || width === 0) return;
    let shown: string | null = null;
    const draw = () => {
      const spans = titlesAt(timeline, engine.time.get());
      const key = spans.map(span => span.titleId).join("|");
      if (key === shown) return;
      shown = key;
      const context = sizeCanvas(canvas, width, height);
      if (context === null) return;
      for (const span of spans) {
        const title = document.titles.find(other => other.id === span.titleId);
        if (title !== undefined) drawTitle(context, title, { width, height });
      }
    };
    draw();
    return engine.time.subscribe(draw);
  }, [engine, timeline, document.titles, width, height]);

  const editTitleAt = (event: MouseEvent<HTMLDivElement>) => {
    const context = overlay.current?.getContext("2d");
    if (context === null || context === undefined) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const shown = titlesAt(timeline, engine.time.get()).flatMap(span =>
      document.titles.filter(title => title.id === span.titleId)
    );
    const hit = titleAtPoint(
      shown,
      { width, height },
      titleMeasure(context),
      event.clientX - rect.left,
      event.clientY - rect.top
    );
    if (hit === undefined) return;
    editor.commands.select({ kind: "title", id: hit.id });
    requestAnimationFrame(() =>
      window.document
        .querySelector<HTMLTextAreaElement>(`textarea[aria-label="${t("movieEditor.titleText")}"]`)
        ?.focus()
    );
  };

  const boxStyle: CSSProperties = { width, height };
  return (
    <div ref={area} className={className ?? classes.stageArea}>
      <div ref={box} className={classes.stage} style={boxStyle} onDoubleClick={editTitleAt}>
        <canvas ref={overlay} className={classes.overlay} width={1} height={1} aria-hidden />
        {missing && (
          <div className={classes.missing}>
            <IconPhotoOff size={28} />
            <span>{t("movieEditor.missing")}</span>
          </div>
        )}
      </div>
    </div>
  );
}
