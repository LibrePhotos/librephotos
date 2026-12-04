import type { SetupStep } from "@librephotos/api-client";
import { Text } from "@mantine/core";
import { useNavigate } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks";
import { AuthCard } from "../auth/AuthCard";
import { SetupEnd } from "./SetupEnd";
import { SetupFolderStep } from "./SetupFolderStep";
import { useSetupGoal } from "./setupGoal";
import { SetupGoalStep } from "./SetupGoalStep";
import { NOTHING_TYPED, SetupNameStep } from "./SetupNameStep";
import { useInstallation } from "./useInstallation";
import { SETUP_QUESTIONS, useSetupSteps, type SetupScreen } from "./useSetupSteps";

type Props = Readonly<{
  resumeAt?: SetupStep;
  onComplete: () => void;
}>;

function heading(t: TFunction, screen: SetupScreen, isThisComputer: boolean, isReading: boolean) {
  if (screen === "goal") {
    return {
      title: t("setup.goal_title"),
      description: isThisComputer ? t("setup.goal_here") : t("setup.goal_server"),
    };
  }
  if (screen === "name") return { title: t("setup.name_title"), description: t("setup.name_text") };
  if (screen === "folder") return { title: t("setup.folder_title"), description: t("setup.folder_text") };
  return isReading
    ? { title: t("setup.end_reading_title"), description: t("setup.end_reading_text") }
    : { title: t("setup.end_title"), description: t("setup.end_text") };
}

export function FirstTimeSetup({ resumeAt, onComplete }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isThisComputer } = useInstallation();
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const { screen, setScreen, finish, isSaving } = useSetupSteps(resumeAt);
  const [goal, setGoal] = useSetupGoal();
  const [isReading, setIsReading] = useState(false);
  const [typed, setTyped] = useState(NOTHING_TYPED);
  const title = useRef<HTMLHeadingElement>(null);
  const announced = useRef(screen);
  const question = SETUP_QUESTIONS.findIndex(each => each === screen);

  useEffect(() => {
    if (announced.current === screen) return;
    announced.current = screen;
    title.current?.focus();
  }, [screen]);

  const readPhotos = () => {
    setIsReading(true);
    finish();
  };
  const open = () => {
    onComplete();
    void navigate({ to: "/" });
  };

  return (
    <AuthCard
      wide
      titleRef={title}
      {...heading(t, screen, isThisComputer, isReading)}
      top={
        <Text size="sm" c="dimmed" ta="center">
          {question < 0
            ? t("setup.finished")
            : t("setup.question", { number: question + 1, count: SETUP_QUESTIONS.length })}
        </Text>
      }
    >
      {screen === "goal" && <SetupGoalStep goal={goal} onChoose={setGoal} onContinue={() => setScreen("name")} />}
      {screen === "name" && (
        <SetupNameStep
          goal={goal}
          typed={typed}
          onBack={values => {
            setTyped(values);
            setScreen("goal");
          }}
          onSignedIn={() => setScreen("folder")}
          onAlreadySetUp={onComplete}
        />
      )}
      {screen === "folder" && <SetupFolderStep onReading={readPhotos} onWithoutFolder={finish} isSaving={isSaving} />}
      {screen === "end" && (
        <SetupEnd user={user} goal={goal} isReading={isReading} onOpen={open} onLeave={onComplete} />
      )}
    </AuthCard>
  );
}
