import { modShortcut } from "@librephotos/photo-editor/shell/editorHotkeys";
import { ActionIcon } from "@mantine/core";
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconVolume,
  IconVolumeOff,
} from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import type { TrimPlayer } from "../playback/trimPlayer";
import { CutNote, CutSwitch } from "./CutChoice";
import classes from "./TrimEditor.module.css";
import type { TrimRange } from "./trimState";
import { formatKeep } from "./trimTime";
import { LiveTime } from "./TrimTransport";

type Props = Readonly<{
  player: TrimPlayer;
  playing: boolean;
  muted: boolean;
  sound: boolean;
  onMute: () => void;
  range: TrimRange;
  keyframe: number | null;
  kept: number;
  duration: number;
  onExact: (exact: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  timeline: React.ReactNode;
}>;

const ICON = 22;

export function TrimPhonePanel(props: Props) {
  const { player, playing, muted, sound, onMute, range, keyframe, kept, duration, onExact, timeline } = props;
  const { t } = useTranslation();
  const playLabel = playing ? t("trim.pause") : t("trim.play");
  const muteLabel = muted ? t("trim.unmute") : t("trim.mute");
  const undoLabel = t("editor.undo", { shortcut: modShortcut("Z") });
  const redoLabel = t("editor.redo", { shortcut: modShortcut("Shift+Z") });
  return (
    <div className={classes.phonePanel}>
      <div className={classes.phoneHead}>
        <span className={classes.numbers}>
          <LiveTime player={player} className={classes.phoneTime} />
          <span className={classes.dimmed}> · {t("trim.keepLength", { length: formatKeep(kept) })}</span>
        </span>
        <div className={classes.phoneButtons}>
          <ActionIcon
            variant="subtle"
            color="gray"
            size={44}
            radius="xl"
            aria-label={undoLabel}
            disabled={!props.canUndo}
            onClick={props.onUndo}
          >
            <IconArrowBackUp size={ICON} />
          </ActionIcon>
          <ActionIcon
            variant="subtle"
            color="gray"
            size={44}
            radius="xl"
            aria-label={redoLabel}
            disabled={!props.canRedo}
            onClick={props.onRedo}
          >
            <IconArrowForwardUp size={ICON} />
          </ActionIcon>
          {sound && (
            <ActionIcon variant="subtle" color="gray" size={44} radius="xl" aria-label={muteLabel} onClick={onMute}>
              {muted ? <IconVolumeOff size={ICON} /> : <IconVolume size={ICON} />}
            </ActionIcon>
          )}
        </div>
      </div>
      {timeline}
      <div className={classes.phoneControls}>
        <ActionIcon className={classes.phonePlay} size={56} radius="xl" aria-label={playLabel} onClick={player.toggle}>
          {playing ? <IconPlayerPauseFilled size={24} /> : <IconPlayerPlayFilled size={24} />}
        </ActionIcon>
        <div className={classes.phoneCut}>
          <CutSwitch exact={range.exact} onChange={onExact} />
          <div className={classes.noteSlot}>
            <CutNote range={range} keyframe={keyframe} duration={duration} />
          </div>
        </div>
      </div>
    </div>
  );
}
