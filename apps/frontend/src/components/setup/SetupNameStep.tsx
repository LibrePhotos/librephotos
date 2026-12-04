import { Button, Group, PasswordInput, Stack, Text, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api_client/api";
import { useLoginMutation, useSignUpMutation } from "../../api_client/auth";
import { reportSignupError } from "../../util/apiErrors";
import type { SetupGoal } from "./setupGoal";
import { splitName } from "./setupName";
import { makeSetupNameSchema } from "./SetupNameStep.schema";

type Props = Readonly<{
  goal: SetupGoal;
  onBack: () => void;
  onSignedIn: () => void;
  onAlreadySetUp: () => void;
}>;

export function SetupNameStep({ goal, onBack, onSignedIn, onAlreadySetUp }: Props) {
  const { t } = useTranslation();
  const { mutate: signUp, isPending: isSigningUp } = useSignUpMutation({ reportsErrors: true });
  const { mutate: signIn, isPending: isSigningIn } = useLoginMutation({ navigateOnSuccess: false });
  const [createdUsername, setCreatedUsername] = useState<string | null>(null);
  const form = useForm({
    initialValues: { name: "", password: "" },
    validate: schemaResolver(makeSetupNameSchema(t), { sync: true }),
  });

  const submit = ({ name, password }: typeof form.values) => {
    const enter = (username: string) => signIn({ username, password }, { onSuccess: onSignedIn });
    if (createdUsername !== null) {
      enter(createdUsername);
      return;
    }
    signUp(
      { ...splitName(name), password },
      {
        onSuccess: ({ username }) => {
          setCreatedUsername(username);
          enter(username);
        },
        onError: error => {
          reportSignupError(error);
          if (error instanceof ApiError && error.serverCode === "setup_done") onAlreadySetUp();
        },
      }
    );
  };

  return (
    <form onSubmit={form.onSubmit(submit)}>
      <Stack gap="md">
        <TextInput
          label={t("setup.name_label")}
          name="name"
          autoComplete="username"
          disabled={createdUsername !== null}
          {...form.getInputProps("name")}
        />
        <PasswordInput
          label={t("setup.password_label")}
          description={t(`setup.password_${goal}`)}
          name="password"
          autoComplete="new-password"
          {...form.getInputProps("password")}
        />
        {createdUsername === null ? null : (
          <Text size="sm" c="dimmed">
            {t("setup.sign_in_again")}
          </Text>
        )}
        <Group grow>
          {createdUsername === null ? (
            <Button variant="default" onClick={onBack}>
              {t("setup.back")}
            </Button>
          ) : null}
          <Button type="submit" loading={isSigningUp || isSigningIn}>
            {createdUsername === null ? t("continue") : t("login.signin")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
