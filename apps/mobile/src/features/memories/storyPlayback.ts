export type StoryKind = "photo" | "video";

export type StoryPlan = Readonly<{
  kinds: readonly StoryKind[];
  photoMs: number;
}>;

export type StoryState = Readonly<{
  index: number;
  play: number;
  elapsed: number;
  duration: number | null;
  still: boolean;
  held: boolean;
  away: boolean;
  finished: boolean;
}>;

export type StoryAction =
  | Readonly<{ type: "tick"; ms: number }>
  | Readonly<{ type: "next" }>
  | Readonly<{ type: "previous" }>
  | Readonly<{ type: "hold"; held: boolean }>
  | Readonly<{ type: "away"; away: boolean }>
  | Readonly<{ type: "position"; play: number; ms: number; duration: number }>
  | Readonly<{ type: "ended"; play: number }>
  | Readonly<{ type: "failed"; play: number }>;

function durationAt(plan: StoryPlan, index: number): number | null {
  return plan.kinds[index] === "video" ? null : plan.photoMs;
}

export function startStory(plan: StoryPlan): StoryState {
  return {
    index: 0,
    play: 0,
    elapsed: 0,
    duration: durationAt(plan, 0),
    still: plan.kinds[0] !== "video",
    held: false,
    away: false,
    finished: plan.kinds.length === 0,
  };
}

export function storyPaused(state: StoryState): boolean {
  return state.held || state.away;
}

function moveTo(state: StoryState, plan: StoryPlan, index: number): StoryState {
  if (index >= plan.kinds.length) return { ...state, finished: true };
  const target = Math.max(0, index);
  return {
    ...state,
    index: target,
    play: state.play + 1,
    elapsed: 0,
    duration: durationAt(plan, target),
    still: plan.kinds[target] !== "video",
  };
}

function tick(state: StoryState, plan: StoryPlan, ms: number): StoryState {
  if (!state.still || storyPaused(state) || state.duration === null) return state;
  const elapsed = Math.min(state.elapsed + ms, state.duration);
  return elapsed >= state.duration ? moveTo(state, plan, state.index + 1) : { ...state, elapsed };
}

function position(state: StoryState, ms: number, duration: number): StoryState {
  if (state.still) return state;
  const length = duration > 0 ? duration : state.duration;
  const elapsed = length === null ? ms : Math.min(ms, length);
  return length === state.duration && elapsed === state.elapsed ? state : { ...state, duration: length, elapsed };
}

export function storyStep(state: StoryState, action: StoryAction, plan: StoryPlan): StoryState {
  if (state.finished) return state;
  switch (action.type) {
    case "tick":
      return tick(state, plan, action.ms);
    case "next":
      return moveTo(state, plan, state.index + 1);
    case "previous":
      return moveTo(state, plan, state.index - 1);
    case "hold":
      return { ...state, held: action.held };
    case "away":
      return { ...state, away: action.away };
    case "position":
      return action.play === state.play ? position(state, action.ms, action.duration) : state;
    case "ended":
      return action.play === state.play && !state.still ? moveTo(state, plan, state.index + 1) : state;
    case "failed":
      return action.play === state.play && !state.still ? { ...state, elapsed: 0, duration: plan.photoMs, still: true } : state;
  }
}

export function storyProgress(state: StoryState): number {
  if (state.duration === null || state.duration <= 0) return 0;
  return Math.min(state.elapsed / state.duration, 1);
}
