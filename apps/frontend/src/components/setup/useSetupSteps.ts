import type { SetupStep } from "@librephotos/api-client";
import { useState } from "react";
import { useSaveSetupStepMutation } from "../../api_client/auth";

export type SetupScreen = "goal" | "name" | "folder" | "end";

export const SETUP_QUESTIONS = ["goal", "name", "folder"] as const satisfies readonly SetupScreen[];

const SCREEN_OF: Readonly<Record<SetupStep, SetupScreen>> = { library: "folder" };

export function useSetupSteps(resumeAt: SetupStep | undefined) {
  const [screen, setScreen] = useState<SetupScreen>(resumeAt === undefined ? "goal" : SCREEN_OF[resumeAt]);
  const { mutate: saveStep, isPending: isSaving } = useSaveSetupStepMutation();

  const finish = () => saveStep(null, { onSuccess: () => setScreen("end") });

  return { screen, setScreen, finish, isSaving };
}
