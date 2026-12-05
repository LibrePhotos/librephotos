import { Alert, Anchor, Button, Group, PasswordInput, Stack, Text, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SetupGoal } from "./setupGoal";
import { makeSetupNameSchema } from "./SetupNameStep.schema";
import { useInstallation } from "./useInstallation";
import { useSetupAccount } from "./useSetupAccount";

type TypedName = Readonly<{ name: string; password: string }>;

export const NOTHING_TYPED: TypedName = { name: "", password: "" };

type PasswordChoice = Readonly<{
  canGoWithout: boolean;
  isWithout: boolean;
  onChange: (wantsPassword: boolean) => void;
}>;

type Props = Readonly<{
  goal: SetupGoal;
  choice: PasswordChoice;
  typed: TypedName;
  onBack: (typed: TypedName) => void;
  onSignedIn: () => void;
  onAlreadySetUp: () => void;
}>;

function PasswordSwitch({ choice: { canGoWithout, isWithout, onChange } }: Pick<Props, "choice">) {
  const { t } = useTranslation();
  if (!canGoWithout) return null;
  return (
    <Anchor component="button" type="button" size="sm" ta="left" onClick={() => onChange(isWithout)}>
      {isWithout ? t("setup.want_password") : t("setup.want_no_password")}
    </Anchor>
  );
}

function WithoutPassword() {
  const { t } = useTranslation();
  const { kind } = useInstallation();
  return (
    <Text size="sm">
      {t("setup.without_password")} {kind === "macos" ? t("setup.own_account_macos") : t("setup.own_account_windows")}
    </Text>
  );
}

export function SetupNameStep({ goal, choice, typed, onBack, onSignedIn, onAlreadySetUp }: Props) {
  const { t } = useTranslation();
  const { isThisComputer } = useInstallation();
  const { isWithout, onChange } = choice;
  const [isTooLate, setIsTooLate] = useState(false);
  const { createWithPassword, createWithoutPassword, isCreated, isPending } = useSetupAccount({
    onSignedIn,
    onAlreadySetUp,
    onPasswordNeeded: () => {
      setIsTooLate(true);
      onChange(true);
    },
  });
  const form = useForm({
    initialValues: { ...typed },
    validate: schemaResolver(makeSetupNameSchema(t, !isWithout), { sync: true }),
  });

  return (
    <form
      onSubmit={form.onSubmit(({ name, password }) =>
        isWithout ? createWithoutPassword(name) : createWithPassword(name, password)
      )}
    >
      <Stack gap="md">
        <TextInput
          label={t("setup.name_label")}
          name="name"
          autoComplete="username"
          disabled={isCreated}
          {...form.getInputProps("name")}
        />
        {isTooLate ? <Alert variant="light">{t("setup.password_needed")}</Alert> : null}
        {isWithout ? (
          <WithoutPassword />
        ) : (
          <PasswordInput
            label={t("setup.password_label")}
            description={isThisComputer && goal === "find" ? t("setup.password_here") : t(`setup.password_${goal}`)}
            name="password"
            autoComplete="new-password"
            {...form.getInputProps("password")}
          />
        )}
        <PasswordSwitch choice={choice} />
        {isCreated ? (
          <Text size="sm" c="dimmed">
            {t("setup.sign_in_again")}
          </Text>
        ) : null}
        <Group grow>
          {isCreated ? null : (
            <Button variant="default" onClick={() => onBack(form.getValues())}>
              {t("setup.back")}
            </Button>
          )}
          <Button type="submit" loading={isPending}>
            {isCreated ? t("login.signin") : t("continue")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
