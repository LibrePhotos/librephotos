import { ActionIcon, Tooltip } from "@mantine/core";
import {
  IconArrowsMaximize,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerSkipBackFilled,
  IconPlayerSkipForwardFilled,
} from "@tabler/icons-react";
import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { TOOLBAR_BUTTON } from "../../lightbox/LightboxToolbarButton";
import type { TrimPlayer } from "../playback/trimPlayer";
import { formatPosition } from "../timeline/format";
import classes from "./TrimEditor.module.css";

export function LiveTime({ player, className }: Readonly<{ player: TrimPlayer; className?: string }>) {
  const element = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = () => {
      if (element.current) element.current.textContent = formatPosition(player.time.get());
    };
    show();
    return player.time.subscribe(show);
  }, [player]);
  return <span ref={element} className={className} />;
}

type Props = Readonly<{
  player: TrimPlayer;
  playing: boolean;
  onToStart: () => void;
  onToEnd: () => void;
  onFullscreen: () => void;
}>;

function Control({
  label,
  onClick,
  children,
}: Readonly<{ label: string; onClick: () => void; children: React.ReactNode }>) {
  return (
    <Tooltip label={label}>
      <ActionIcon {...TOOLBAR_BUTTON} aria-label={label} onClick={onClick}>
        {children}
      </ActionIcon>
    </Tooltip>
  );
}

export function TrimTransport({ player, playing, onToStart, onToEnd, onFullscreen }: Props) {
  const { t } = useTranslation();
  return (
    <div className={classes.transport}>
      <LiveTime player={player} className={classes.timecode} />
      <div className={classes.transportMiddle}>
        <Control label={t("trim.toStart")} onClick={onToStart}>
          <IconPlayerSkipBackFilled size={18} />
        </Control>
        <Control label={playing ? t("trim.pause") : t("trim.play")} onClick={player.toggle}>
          {playing ? <IconPlayerPauseFilled size={22} /> : <IconPlayerPlayFilled size={22} />}
        </Control>
        <Control label={t("trim.toEnd")} onClick={onToEnd}>
          <IconPlayerSkipForwardFilled size={18} />
        </Control>
      </div>
      <Control label={t("trim.fullscreen")} onClick={onFullscreen}>
        <IconArrowsMaximize size={18} />
      </Control>
    </div>
  );
}
