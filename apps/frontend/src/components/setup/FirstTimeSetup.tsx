import type { SetupStep } from "@librephotos/api-client";
import { Text } from "@mantine/core";
import { useNavigate } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks";
import { readOpenKey } from "../../util/storage";
import { AuthCard } from "../auth/AuthCard";
import { SetupEnd } from "./SetupEnd";
import { SetupFolderStep } from "./SetupFolderStep";
import { useSetupGoal } from "./setupGoal";
import { SetupGoalStep } from "./SetupGoalStep";
import { NOTHING_TYPED, SetupNameStep, type Protection } from "./SetupNameStep";
import { useInstallation } from "./useInstallation";
import { SETUP_QUESTIONS, useSetupSteps, type SetupScreen } from "./useSetupSteps";

type Props = Readonly<{
  resumeAt?: SetupStep;
  onComplete: () => void;
}>;

type Shown = Readonly<{ isThisComputer: boolean; protection: Protection; isReading: boolean }>;

function heading(t: TFunction, screen: SetupScreen, { isThisComputer, protection, isReading }: Shown) {
  if (screen === "goal") {
    return {
      title: t("setup.goal_title"),
      description: isThisComputer ? t("setup.goal_here") : t("setup.goal_server"),
    };
  }
  if (screen === "name") {
    const descriptions = {
      none: t("setup.name_text_without"),
      asking: t("setup.name_text_asking"),
      password: t("setup.name_text"),
    };
    return { title: t("setup.name_title"), description: descriptions[protection] };
  }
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
  const [wanted, setWanted] = useState<Protection>("none");
  const canGoWithout = goal === "find" && isThisComputer && readOpenKey() !== null;
  const protection = canGoWithout ? wanted : "password";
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
      {...heading(t, screen, { isThisComputer, protection, isReading })}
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
          choice={{ canGoWithout, protection, onChange: setWanted }}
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
