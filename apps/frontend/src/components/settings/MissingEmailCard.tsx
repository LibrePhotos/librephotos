import type { User } from "@librephotos/api-client";
import { Anchor, Button, Group, PasswordInput, Stack, Text, TextInput, Title } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { Link } from "@tanstack/react-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api_client/apiError";
import {
  useCurrentUserSelfDetailsQuery,
  useFetchUserListQuery,
  useUpdateUserMutation,
} from "../../api_client/user/hooks";
import { reportUserSaveError } from "../../util/apiErrors";
import { useSavedPasswordKey } from "../auth/useSavedPasswordKey";
import { makeMissingEmailSchema } from "./MissingEmail.schema";
import { SettingsCard } from "./SettingsCard";

function OwnEmailForm({ user }: Readonly<{ user: User }>) {
  const { t } = useTranslation();
  const updateUser = useUpdateUserMutation({ reportsErrors: true });
  const [mustUseProfile, setMustUseProfile] = useState(false);
  const passwordKey = useSavedPasswordKey();
  const form = useForm({
    initialValues: { email: "", currentPassword: "" },
    validate: schemaResolver(makeMissingEmailSchema(t), { sync: true }),
  });
  const hasPassword = user.has_password !== false;

  const save = form.onSubmit(({ email, currentPassword }) => {
    updateUser.mutate(
      { id: user.id, email, ...(hasPassword && { current_password: currentPassword }) },
      {
        onError: error => {
          if (error instanceof ApiError && error.serverCode === "reauthentication_required") {
            setMustUseProfile(true);
            return;
          }
          reportUserSaveError(error);
        },
      }
    );
  });

  return (
    <form onSubmit={save}>
      <Title order={5}>{t("emailsettings.missing.title")}</Title>
      <Text size="sm" mb="sm">
        {t("emailsettings.missing.text", { link: t("passwordreset.forgotpassword") })}
      </Text>
      <Group align="flex-start">
        <TextInput
          w={{ base: "100%", xs: 240 }}
          inputMode="email"
          autoComplete="email"
          withAsterisk
          label={t("settings.email")}
          {...form.getInputProps("email")}
        />
        {hasPassword && (
          <PasswordInput
            w={{ base: "100%", xs: 240 }}
            required
            autoComplete="current-password"
            label={t("settings.password.currentpassword")}
            {...form.getInputProps("currentPassword")}
            {...passwordKey}
          />
        )}
      </Group>
      <Button type="submit" mt="sm" loading={updateUser.isPending}>
        {t("emailsettings.missing.save")}
      </Button>
      {mustUseProfile && (
        <Text size="sm" mt="sm" role="alert">
          {t("emailsettings.missing.signinagain")}{" "}
          <Anchor size="sm" renderRoot={props => <Link {...props} to="/profile" />}>
            {t("usersettings.account.openprofile")}
          </Anchor>
        </Text>
      )}
    </form>
  );
}

export function MissingEmailCard() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const { data: accounts } = useFetchUserListQuery();
  if (!user) return null;
  const others = (accounts ?? []).filter(account => account.id !== user.id && account.email === "").length;
  if (user.email !== "" && others === 0) return null;
  return (
    <SettingsCard data-testid="missing-email">
      <Stack>
        {user.email === "" && <OwnEmailForm user={user} />}
        {others > 0 && (
          <Text size="sm" c="dimmed">
            {t("emailsettings.missing.others", { count: others })}
          </Text>
        )}
      </Stack>
    </SettingsCard>
  );
}
