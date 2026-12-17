import cx from "clsx";
import React from "react";
import { rulerStep, rulerText } from "./trimTime";
import classes from "./TrimTimeline.module.css";

type Props = Readonly<{ duration: number; width: number; onSeek: (time: number) => void }>;

const LABEL_ROOM = 44;

export function TrimRuler({ duration, width, onSeek }: Props) {
  if (!(duration > 0) || !(width > 0)) return <div className={classes.ruler} />;
  const step = rulerStep(duration, width);
  const minor = step / 5;
  const ticks: { time: number; major: boolean }[] = [];
  for (let index = 0; index * minor <= duration + 0.0001; index++) {
    ticks.push({ time: index * minor, major: index % 5 === 0 });
  }
  return (
    <div
      className={classes.ruler}
      aria-hidden
      onPointerDown={event => {
        const box = event.currentTarget.getBoundingClientRect();
        onSeek((Math.min(Math.max(0, event.clientX - box.left), box.width) / box.width) * duration);
      }}
    >
      {ticks.map(({ time, major }) => {
        const position = { left: (time / duration) * width };
        return (
          <React.Fragment key={time}>
            <span className={cx(classes.tick, major && classes.major)} style={position} />
            {major && position.left + LABEL_ROOM <= width && (
              <span className={classes.tickLabel} style={position}>
                {rulerText(time, step)}
              </span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
