import { ActionIcon, Tooltip } from "@mantine/core";
import {
  IconMaximize,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerSkipBackFilled,
  IconPlayerSkipForwardFilled,
  IconVolume,
  IconVolumeOff,
} from "@tabler/icons-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { neighbourCut } from "../editor/commands";
import { EditorButton } from "../editor/EditorButton";
import { useEditor } from "../editor/EditorContext";
import { useStore } from "../playback/useStore";
import { formatPosition } from "../timeline/format";
import { Timecode } from "./Timecode";
import classes from "./Viewer.module.css";

export function PlayButton({ size = "lg" }: Readonly<{ size?: "lg" | "xl" }>) {
  const { t } = useTranslation();
  const { engine, timeline, skimming } = useEditor();
  const state = useStore(engine.state);
  const label = state.playing ? t("movieEditor.pause") : t("movieEditor.play");
  return (
    <EditorButton
      label={label}
      shortcut="Space"
      size={size}
      reason={timeline.total <= 0 ? t("movieEditor.emptyMovie") : null}
      onClick={() => {
        skimming.release();
        engine.toggle();
      }}
    >
      {state.playing ? <IconPlayerPauseFilled size={22} /> : <IconPlayerPlayFilled size={22} />}
    </EditorButton>
  );
}

export function Transport({ stage }: Readonly<{ stage: () => HTMLElement | null }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  const { engine, timeline, skimming } = editor;
  const [muted, setMuted] = useState(false);
  const jump = (direction: 1 | -1) => skimming.seek(neighbourCut(timeline, engine.time.get(), direction));
  return (
    <div className={classes.transport}>
      <Timecode className={classes.timecode} />
      <div className={classes.transportMiddle}>
        <Tooltip label={`${t("movieEditor.previousCut")} (↑)`}>
          <ActionIcon variant="subtle" color="gray" aria-label={t("movieEditor.previousCut")} onClick={() => jump(-1)}>
            <IconPlayerSkipBackFilled size={16} />
          </ActionIcon>
        </Tooltip>
        <PlayButton />
        <Tooltip label={`${t("movieEditor.nextCut")} (↓)`}>
          <ActionIcon variant="subtle" color="gray" aria-label={t("movieEditor.nextCut")} onClick={() => jump(1)}>
            <IconPlayerSkipForwardFilled size={16} />
          </ActionIcon>
        </Tooltip>
      </div>
      <div className={classes.transportEnd}>
        <span className={classes.total}>{formatPosition(timeline.total)}</span>
        <Tooltip label={muted ? t("movieEditor.unmute") : t("movieEditor.mute")}>
          <ActionIcon
            variant="subtle"
            color="gray"
            aria-label={muted ? t("movieEditor.unmute") : t("movieEditor.mute")}
            aria-pressed={muted}
            onClick={() => {
              engine.setMuted(!muted);
              setMuted(!muted);
            }}
          >
            {muted ? <IconVolumeOff size={18} /> : <IconVolume size={18} />}
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t("movieEditor.fullScreen")}>
          <ActionIcon
            variant="subtle"
            color="gray"
            aria-label={t("movieEditor.fullScreen")}
            onClick={() => void stage()?.requestFullscreen?.()}
          >
            <IconMaximize size={18} />
          </ActionIcon>
        </Tooltip>
      </div>
    </div>
  );
}
