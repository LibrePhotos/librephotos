import { ActionIcon } from "@mantine/core";
import { IconPlayerPauseFilled, IconPlayerPlayFilled, IconVolume, IconVolumeOff } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import type { TrimPlayer } from "../playback/trimPlayer";
import { CutNote, CutSwitch } from "./CutChoice";
import classes from "./TrimEditor.module.css";
import type { TrimRange } from "./trimState";
import { formatLength } from "./trimTime";
import { LiveTime } from "./TrimTransport";

type Props = Readonly<{
  player: TrimPlayer;
  playing: boolean;
  muted: boolean;
  onMute: () => void;
  range: TrimRange;
  keyframe: number | null;
  onExact: (exact: boolean) => void;
  timeline: React.ReactNode;
}>;

export function TrimPhonePanel({ player, playing, muted, onMute, range, keyframe, onExact, timeline }: Props) {
  const { t } = useTranslation();
  const playLabel = playing ? t("trim.pause") : t("trim.play");
  const muteLabel = muted ? t("trim.unmute") : t("trim.mute");
  return (
    <div className={classes.phonePanel}>
      <div className={classes.phoneHead}>
        <span className={classes.numbers}>
          <LiveTime player={player} className={classes.phoneTime} />
          <span className={classes.dimmed}>
            {" "}
            · {t("trim.keepLength", { length: formatLength(range.end - range.start) })}
          </span>
        </span>
        <ActionIcon variant="subtle" color="gray" size={44} radius="xl" aria-label={muteLabel} onClick={onMute}>
          {muted ? <IconVolumeOff size={22} /> : <IconVolume size={22} />}
        </ActionIcon>
      </div>
      {timeline}
      <div className={classes.phoneControls}>
        <ActionIcon className={classes.phonePlay} size={56} radius="xl" aria-label={playLabel} onClick={player.toggle}>
          {playing ? <IconPlayerPauseFilled size={24} /> : <IconPlayerPlayFilled size={24} />}
        </ActionIcon>
        <div className={classes.phoneCut}>
          <CutSwitch exact={range.exact} onChange={onExact} />
          <CutNote exact={range.exact} start={range.start} keyframe={keyframe} />
        </div>
      </div>
    </div>
  );
}
