import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import {
  startStory,
  storyPaused,
  storyStep,
  type StoryAction,
  type StoryKind,
  type StoryPlan,
  type StoryState,
} from "./storyPlayback";

export const STORY_TICK_MS = 50;

export function useStoryPlayback(kinds: readonly StoryKind[], photoMs: number) {
  const plan = useMemo<StoryPlan>(() => ({ kinds, photoMs }), [kinds, photoMs]);
  const planRef = useRef(plan);
  useEffect(() => {
    planRef.current = plan;
  }, [plan]);
  const [state, setState] = useState<StoryState>(() => startStory(plan));

  const dispatch = useCallback((action: StoryAction) => {
    setState((current) => storyStep(current, action, planRef.current));
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => dispatch({ type: "away", away: next !== "active" }));
    return () => subscription.remove();
  }, [dispatch]);

  const ticking = state.still && !storyPaused(state) && !state.finished && state.duration !== null;
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = setInterval(() => dispatch({ type: "tick", ms: STORY_TICK_MS }), STORY_TICK_MS);
    return () => clearInterval(timer);
  }, [ticking, dispatch]);

  return { state, dispatch };
}
