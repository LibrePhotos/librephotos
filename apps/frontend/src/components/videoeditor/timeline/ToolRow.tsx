import { ActionIcon, FileButton, Slider, Tooltip } from "@mantine/core";
import {
  IconLetterA,
  IconMagnet,
  IconMusic,
  IconPlus,
  IconScissors,
  IconTrash,
  IconZoomIn,
  IconZoomOut,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { EditorButton } from "../editor/EditorButton";
import { useEditor, useTimelineView } from "../editor/EditorContext";
import type { EditorActions } from "../editor/useEditorActions";
import { MUSIC_ACCEPT, useMusicFile } from "../inspector/useMusicFile";
import { Timecode } from "../viewer/Timecode";
import { formatPosition } from "./format";
import { sliderToZoom, zoomToSlider } from "./geometry";
import classes from "./ToolRow.module.css";

export function ToolRow({ actions, onAdd }: Readonly<{ actions: EditorActions; onAdd: () => void }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  const view = useTimelineView();
  const music = useMusicFile();
  const empty = editor.document.clips.length === 0;
  return (
    <div className={classes.row}>
      <EditorButton
        label={t("movieEditor.split")}
        shortcut="B"
        onClick={actions.split}
        reason={empty ? t("movieEditor.emptyMovie") : null}
      >
        <IconScissors size={18} />
      </EditorButton>
      <EditorButton
        label={t("movieEditor.delete")}
        shortcut="Delete"
        onClick={actions.remove}
        reason={editor.selection.kind === "none" ? t("movieEditor.nothingSelected") : null}
      >
        <IconTrash size={18} />
      </EditorButton>
      <span className={classes.separator} />
      <EditorButton
        label={t("movieEditor.addTitle")}
        shortcut="Ctrl+T"
        onClick={actions.title}
        reason={empty ? t("movieEditor.emptyMovie") : null}
      >
        <IconLetterA size={18} />
      </EditorButton>
      <FileButton accept={MUSIC_ACCEPT} onChange={file => file !== null && music.choose(file)}>
        {props => (
          <Tooltip label={t("movieEditor.addMusic")}>
            <ActionIcon
              {...props}
              variant="subtle"
              color="gray"
              size="lg"
              aria-label={t("movieEditor.addMusic")}
              loading={music.uploading}
            >
              <IconMusic size={18} />
            </ActionIcon>
          </Tooltip>
        )}
      </FileButton>
      <EditorButton label={t("movieEditor.addClips")} onClick={onAdd}>
        <IconPlus size={18} />
      </EditorButton>
      <div className={classes.middle}>
        <Timecode className={classes.timecode} />
        <span className={classes.total}>/ {formatPosition(editor.timeline.total)}</span>
      </div>
      <EditorButton
        label={t("movieEditor.snapping")}
        shortcut="N"
        onClick={view.toggleSnapping}
        pressed={view.snapping}
      >
        <IconMagnet size={18} />
      </EditorButton>
      <span className={classes.separator} />
      <EditorButton label={t("movieEditor.zoomOut")} shortcut="-" onClick={() => view.setPps(view.pps / 1.5)}>
        <IconZoomOut size={18} />
      </EditorButton>
      <Slider
        className={classes.zoom}
        size="sm"
        min={0}
        max={1}
        step={0.001}
        label={null}
        value={zoomToSlider(view.pps)}
        onChange={value => view.setPps(sliderToZoom(value))}
        thumbLabel={t("movieEditor.zoom")}
      />
      <EditorButton label={t("movieEditor.zoomIn")} shortcut="+" onClick={() => view.setPps(view.pps * 1.5)}>
        <IconZoomIn size={18} />
      </EditorButton>
    </div>
  );
}
