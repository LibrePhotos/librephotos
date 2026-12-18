import { ActionIcon } from "@mantine/core";
import { IconMaximize, IconX } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LayoutProps } from "../editor/DesktopLayout";
import { useEditor } from "../editor/EditorContext";
import { EmptyMovie } from "../editor/EmptyMovie";
import { ExportCard } from "../export/ExportCard";
import { MakeMovieButton } from "../export/MakeMovieButton";
import { mediaMissing } from "../timeline/clipName";
import { formatLength, formatPosition } from "../timeline/format";
import { Timeline } from "../timeline/Timeline";
import { AspectMenu } from "../topbar/AspectMenu";
import { SaveState } from "../topbar/SaveState";
import { UndoRedo } from "../topbar/UndoRedo";
import { Stage } from "../viewer/Stage";
import { PlayButton } from "../viewer/Transport";
import classes from "./PhoneLayout.module.css";
import { PhoneToolBar } from "./PhoneToolBar";
import { ToolPanel } from "./ToolPanel";
import { panelFits, type PanelTool } from "./tools";

function PhoneTime() {
  const { engine, timeline } = useEditor();
  const now = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = () => {
      if (now.current !== null) now.current.textContent = formatPosition(engine.time.get());
    };
    show();
    return engine.time.subscribe(show);
  }, [engine]);
  return (
    <span className={classes.time}>
      <span ref={now} className={classes.now} /> / {formatLength(timeline.total)}
    </span>
  );
}

export function PhoneLayout({ actions, make, onAdd, onMusic, onClose }: LayoutProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const stage = useRef<HTMLDivElement>(null);
  const [tool, setTool] = useState<PanelTool | null>(null);
  const selectionKey =
    editor.selection.kind === "clips"
      ? editor.selection.ids.join(",")
      : editor.selection.kind === "title"
        ? editor.selection.id
        : editor.selection.kind === "cut"
          ? `cut:${editor.selection.clipId}`
          : editor.selection.kind;
  const clipId = editor.selection.kind === "clips" ? editor.selection.ids[0] : undefined;
  const clip = clipId === undefined ? undefined : editor.document.clips.find(other => other.id === clipId);
  const [shownFor, setShownFor] = useState(selectionKey);
  if (shownFor !== selectionKey) {
    setShownFor(selectionKey);
    const missing = clip !== undefined && mediaMissing(editor.media[clip.photo_id]);
    if (tool !== null && !panelFits(tool, editor.selection, clip, missing)) setTool(null);
  }
  const empty = editor.document.clips.length === 0;
  return (
    <div className={classes.phone} data-aspect={editor.document.aspect}>
      <header className={classes.bar}>
        <ActionIcon variant="subtle" color="gray" size={44} aria-label={t("movieEditor.close")} onClick={onClose}>
          <IconX size={24} />
        </ActionIcon>
        <span className={classes.saved}>
          <SaveState />
        </span>
        <span className={classes.aspect}>
          <AspectMenu compact />
        </span>
        <MakeMovieButton make={make} compact />
      </header>
      <div className={classes.stage} ref={stage}>
        <Stage className={classes.stageArea} />
      </div>
      <div className={classes.transport}>
        <PhoneTime />
        <PlayButton size="xl" />
        <span className={classes.end}>
          <UndoRedo size="xl" />
          <ActionIcon
            variant="subtle"
            color="gray"
            size="xl"
            aria-label={t("movieEditor.fullScreen")}
            onClick={() => void stage.current?.requestFullscreen?.()}
          >
            <IconMaximize size={20} />
          </ActionIcon>
        </span>
      </div>
      <div className={classes.timeline}>
        {empty ? <EmptyMovie onAdd={onAdd} /> : <Timeline onAdd={onAdd} onMusic={onMusic} />}
      </div>
      <div className={classes.tools}>
        {tool !== null ? (
          <ToolPanel tool={tool} onDone={() => setTool(null)} />
        ) : (
          <PhoneToolBar actions={actions} onPanel={setTool} onAdd={onAdd} />
        )}
      </div>
      <ExportCard make={make} />
    </div>
  );
}
