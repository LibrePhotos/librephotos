import type { SetupStep } from "@librephotos/api-client";
import { useState } from "react";
import { useSaveSetupStepMutation } from "../../api_client/auth";

export const STEP_ACCOUNT = 0;
export const STEP_INDEX: Readonly<Record<SetupStep, number>> = { settings: 1, errors: 2, library: 3, workers: 4 };

type Options = Readonly<{
  resumeAt: SetupStep | undefined;
  onDone: () => void;
}>;

export function useSetupSteps({ resumeAt, onDone }: Options) {
  const [activeStep, setActiveStep] = useState(resumeAt === undefined ? STEP_ACCOUNT : STEP_INDEX[resumeAt]);
  const { mutate: saveStep, isPending: isSaving } = useSaveSetupStepMutation();

  const goTo = (step: SetupStep) =>
    saveStep(step, {
      onSuccess: ({ next_step }) => (next_step === null ? onDone() : setActiveStep(STEP_INDEX[step])),
    });
  const finish = () => saveStep(null, { onSuccess: onDone });

  return { activeStep, setActiveStep, goTo, finish, isSaving };
}
