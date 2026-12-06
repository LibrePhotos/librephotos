import { Alert, Anchor, Button, Group, PasswordInput, Stack, Text, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { OwnerCheckStatus } from "../auth/OwnerCheckStatus";
import { AskingText } from "./AskingText";
import type { SetupGoal } from "./setupGoal";
import { makeSetupNameSchema } from "./SetupNameStep.schema";
import { useInstallation } from "./useInstallation";
import { useSetupAccount } from "./useSetupAccount";

type TypedName = Readonly<{ name: string; password: string }>;

export const NOTHING_TYPED: TypedName = { name: "", password: "" };

export type Protection = "none" | "asking" | "password";

type ProtectionChoice = Readonly<{
  canGoWithout: boolean;
  protection: Protection;
  onChange: (wanted: Protection) => void;
}>;

type Props = Readonly<{
  goal: SetupGoal;
  choice: ProtectionChoice;
  typed: TypedName;
  onBack: (typed: TypedName) => void;
  onSignedIn: () => void;
  onAlreadySetUp: () => void;
}>;

function ProtectionSwitch({ choice: { canGoWithout, protection, onChange } }: Pick<Props, "choice">) {
  const { t } = useTranslation();
  const { kind } = useInstallation();
  if (!canGoWithout) return null;
  const labels = {
    none: kind === "macos" ? t("setup.want_asking_macos") : t("setup.want_asking_windows"),
    asking: t("setup.want_no_asking"),
    password: t("setup.want_no_password"),
  };
  return (
    <Anchor
      component="button"
      type="button"
      size="sm"
      ta="left"
      onClick={() => onChange(protection === "none" ? "asking" : "none")}
    >
      {labels[protection]}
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
  const { protection, onChange } = choice;
  const [whyPassword, setWhyPassword] = useState<"too_late" | "cannot_ask" | null>(null);
  const account = useSetupAccount({
    onSignedIn,
    onAlreadySetUp,
    onPasswordNeeded: () => {
      setWhyPassword("too_late");
      onChange("password");
    },
    onCannotAsk: () => {
      setWhyPassword("cannot_ask");
      onChange("password");
    },
  });
  const form = useForm({
    initialValues: { ...typed },
    validate: schemaResolver(makeSetupNameSchema(t, protection === "password"), { sync: true }),
  });

  return (
    <form
      onSubmit={form.onSubmit(({ name, password }) =>
        protection === "password"
          ? account.createWithPassword(name, password)
          : account.createWithoutPassword(name, protection === "asking")
      )}
    >
      <Stack gap="md">
        <TextInput
          label={t("setup.name_label")}
          name="name"
          autoComplete="username"
          disabled={account.isCreated}
          {...form.getInputProps("name")}
        />
        {protection === "password" && whyPassword !== null ? (
          <Alert variant="light">
            {whyPassword === "too_late" ? t("setup.password_needed") : t("setup.cannot_ask")}
          </Alert>
        ) : null}
        {protection === "none" && <WithoutPassword />}
        {protection === "asking" && <AskingText />}
        {protection === "password" && (
          <PasswordInput
            label={t("setup.password_label")}
            description={isThisComputer && goal === "find" ? t("setup.password_here") : t(`setup.password_${goal}`)}
            name="password"
            autoComplete="new-password"
            {...form.getInputProps("password")}
          />
        )}
        <ProtectionSwitch choice={choice} />
        {protection === "asking" && <OwnerCheckStatus isAsking={account.isSigningUp} refusal={account.refusal} />}
        {account.isCreated ? (
          <Text size="sm" c="dimmed">
            {t("setup.sign_in_again")}
          </Text>
        ) : null}
        <Group grow>
          {account.isCreated ? null : (
            <Button variant="default" onClick={() => onBack(form.getValues())}>
              {t("setup.back")}
            </Button>
          )}
          <Button type="submit" loading={account.isPending}>
            {account.isCreated ? t("login.signin") : t("continue")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
