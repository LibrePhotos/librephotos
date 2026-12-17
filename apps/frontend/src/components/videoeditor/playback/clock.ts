export type Clock = Readonly<{
  time: () => number;
  running: () => boolean;
  start: () => void;
  stop: () => void;
  set: (time: number) => void;
  hold: (held: boolean) => void;
}>;

export function createClock(now: () => number): Clock {
  let anchorTime = 0;
  let anchorNow = now();
  let running = false;
  let held = false;
  const advancing = () => running && !held;
  const time = () => (advancing() ? anchorTime + (now() - anchorNow) / 1000 : anchorTime);
  const rebase = (value: number) => {
    anchorTime = value;
    anchorNow = now();
  };
  return {
    time,
    running: () => running,
    start: () => {
      if (running) return;
      rebase(anchorTime);
      running = true;
    },
    stop: () => {
      if (!running) return;
      rebase(time());
      running = false;
    },
    set: rebase,
    hold: value => {
      if (value === held) return;
      rebase(time());
      held = value;
    },
  };
}
