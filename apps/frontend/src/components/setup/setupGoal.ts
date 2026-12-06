import { z } from "zod";
import { STORAGE_KEYS, useStoredState } from "../../util/storage";

export const SETUP_GOALS = ["find", "phone", "family"] as const;
const setupGoal = z.enum(SETUP_GOALS);
export type SetupGoal = z.infer<typeof setupGoal>;

export const isSetupGoal = (value: string): value is SetupGoal => setupGoal.safeParse(value).success;

export function useSetupGoal(): [SetupGoal, (goal: SetupGoal) => void] {
  const [goal, change] = useStoredState<SetupGoal>(STORAGE_KEYS.setupGoal, setupGoal, "find");
  return [goal, next => change(() => next)];
}
