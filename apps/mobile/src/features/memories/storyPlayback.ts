export type StoryKind = "photo" | "video";

export type StoryPlan = Readonly<{
  kinds: readonly StoryKind[];
  photoMs: number;
}>;

export type StoryState = Readonly<{
  index: number;
  elapsed: number;
  duration: number | null;
  still: boolean;
  paused: boolean;
  finished: boolean;
}>;

export type StoryAction =
  | Readonly<{ type: "tick"; ms: number }>
  | Readonly<{ type: "next" }>
  | Readonly<{ type: "previous" }>
  | Readonly<{ type: "hold"; held: boolean }>
  | Readonly<{ type: "loaded"; ms: number }>
  | Readonly<{ type: "ended" }>
  | Readonly<{ type: "failed" }>;

function durationAt(plan: StoryPlan, index: number): number | null {
  return plan.kinds[index] === "video" ? null : plan.photoMs;
}

export function startStory(plan: StoryPlan): StoryState {
  return {
    index: 0,
    elapsed: 0,
    duration: durationAt(plan, 0),
    still: plan.kinds[0] !== "video",
    paused: false,
    finished: plan.kinds.length === 0,
  };
}

function moveTo(state: StoryState, plan: StoryPlan, index: number): StoryState {
  if (index >= plan.kinds.length) return { ...state, finished: true };
  const target = Math.max(0, index);
  return { ...state, index: target, elapsed: 0, duration: durationAt(plan, target), still: plan.kinds[target] !== "video" };
}

function tick(state: StoryState, plan: StoryPlan, ms: number): StoryState {
  if (state.paused || state.duration === null) return state;
  const elapsed = Math.min(state.elapsed + ms, state.duration);
  return elapsed >= state.duration ? moveTo(state, plan, state.index + 1) : { ...state, elapsed };
}

export function storyStep(state: StoryState, action: StoryAction, plan: StoryPlan): StoryState {
  if (state.finished) return state;
  switch (action.type) {
    case "tick":
      return tick(state, plan, action.ms);
    case "next":
    case "ended":
      return moveTo(state, plan, state.index + 1);
    case "previous":
      return moveTo(state, plan, state.index - 1);
    case "hold":
      return { ...state, paused: action.held };
    case "loaded":
      return state.duration === null ? { ...state, duration: action.ms > 0 ? action.ms : plan.photoMs } : state;
    case "failed":
      return { ...state, duration: plan.photoMs, still: true };
  }
}

export function storyProgress(state: StoryState): number {
  if (state.duration === null || state.duration <= 0) return 0;
  return Math.min(state.elapsed / state.duration, 1);
}
