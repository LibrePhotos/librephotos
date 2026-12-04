import { Button, Group, Radio, Stack, Text } from "@mantine/core";
import { IconDeviceMobile, IconSearch, IconUsers } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import classes from "./FirstTimeSetup.module.css";
import { isSetupGoal, SETUP_GOALS, type SetupGoal } from "./setupGoal";

const ICONS = { find: IconSearch, phone: IconDeviceMobile, family: IconUsers } as const;

type Props = Readonly<{
  goal: SetupGoal;
  onChoose: (goal: SetupGoal) => void;
  onContinue: () => void;
}>;

export function SetupGoalStep({ goal, onChoose, onContinue }: Props) {
  const { t } = useTranslation();
  return (
    <Stack gap="lg">
      <Radio.Group
        value={goal}
        onChange={value => {
          if (isSetupGoal(value)) onChoose(value);
        }}
        aria-label={t("setup.goal_title")}
      >
        <Stack gap="sm">
          {SETUP_GOALS.map(option => {
            const Icon = ICONS[option];
            return (
              <Radio.Card key={option} value={option} className={classes.goal}>
                <Group wrap="nowrap" gap="md">
                  <Icon size={26} className={classes.goalIcon} aria-hidden />
                  <div className={classes.goalText}>
                    <Text fw={600}>{t(`setup.goal_${option}`)}</Text>
                    <Text size="sm" c="dimmed">
                      {t(`setup.goal_${option}_text`)}
                    </Text>
                  </div>
                  <Radio.Indicator />
                </Group>
              </Radio.Card>
            );
          })}
        </Stack>
      </Radio.Group>
      <Button fullWidth onClick={onContinue}>
        {t("continue")}
      </Button>
    </Stack>
  );
}
