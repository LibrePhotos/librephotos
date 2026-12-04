import type { User as UserDetails } from "@librephotos/api-client";
import { userKeys } from "@librephotos/api-client";
import {
  Alert,
  Button,
  Group,
  PasswordInput,
  Radio,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api_client/apiError";
import { useAccessToken, useSsoConfigQuery } from "../../api_client/auth/hooks";
import { useFetchUserSelfDetailsQuery, useUpdateUserMutation, type UserUpdate } from "../../api_client/user/hooks";
import { reportUserSaveError } from "../../util/apiErrors";
import { PageHeader } from "../PageHeader";
import { SettingsPageFrame } from "../SettingsPageFrame";
import { AskEachTimeCard } from "./AskEachTimeCard";
import { LANGUAGE_OPTIONS } from "./languageOptions";
import { PasswordEntry } from "./PasswordEntry";
import { makeProfileSchema, type ProfileValues } from "./Profile.schema";
import { ProfileAvatar } from "./ProfileAvatar";
import { SaveChangesDialog } from "./SaveChangesDialog";
import { ScanDirectoryField } from "./ScanDirectoryField";
import { SettingsCard } from "./SettingsCard";

/** The profile's form values: the stored details, and the password fields locked and empty. */
const valuesOf = (user: Pick<UserDetails, "first_name" | "last_name" | "email" | "public_sharing">): ProfileValues => ({
  first_name: user.first_name,
  last_name: user.last_name,
  email: user.email,
  public_sharing: user.public_sharing,
  password: "",
  passwordConfirm: "",
  changePassword: false,
  currentPassword: "",
});

// The fields an edit is made of: unlocking the password fields alone is not one.
const EDITABLE_FIELDS = ["first_name", "last_name", "email", "public_sharing", "password", "passwordConfirm"] as const;

export function Profile() {
  const { data: auth } = useAccessToken();
  const { data: userSelfDetails } = useFetchUserSelfDetailsQuery(auth?.access?.user_id ?? "");
  const { t, i18n } = useTranslation();
  const form = useForm<ProfileValues>({
    // A cached profile shows at once; the effect below follows it when it loads or changes.
    initialValues: valuesOf(userSelfDetails ?? { first_name: "", last_name: "", email: "", public_sharing: false }),
    validate: schemaResolver(makeProfileSchema(t), { sync: true }),
  });
  const updateUser = useUpdateUserMutation({ reportsErrors: true });
  const { data: ssoConfig } = useSsoConfigQuery();
  const [mustSignInAgain, setMustSignInAgain] = useState(false);
  const queryClient = useQueryClient();

  // What the form starts from and what an edit is measured against: the stored profile, or what
  // was just saved.
  const startFrom = (values: ProfileValues) => {
    form.setValues(values);
    form.resetDirty(values);
  };
  // `form` is a new object every render, not a trigger.
  const loadStored = useEffectEvent((user: UserDetails) => startFrom(valuesOf(user)));
  // The "Save changes?" dialog shows while the profile holds an edit.
  const isEdited = EDITABLE_FIELDS.some(field => form.isDirty(field));

  useEffect(() => {
    if (auth?.access?.user_id) {
      queryClient.invalidateQueries({ queryKey: userKeys.selfDetails() });
    }
  }, [auth?.access?.user_id, queryClient]);

  useEffect(() => {
    if (userSelfDetails) {
      loadStored(userSelfDetails);
    }
  }, [userSelfDetails]);

  if (!userSelfDetails) {
    return null;
  }

  const hasPassword = userSelfDetails.has_password !== false;
  const changesSignIn = form.values.changePassword || form.values.email !== userSelfDetails.email;
  const needsCurrentPassword = hasPassword && changesSignIn;

  const save = form.onSubmit(values => {
    setMustSignInAgain(false);
    const { password, passwordConfirm: _retyped, changePassword, currentPassword, ...edits } = values;
    const newUserData: UserUpdate = { ...userSelfDetails, ...edits };
    delete newUserData.scan_directory;
    delete newUserData.avatar;
    // Locked fields hold no password (locking empties them); the schema checked unlocked ones.
    if (changePassword && password) {
      newUserData.password = password;
    }
    if (needsCurrentPassword) {
      newUserData.current_password = currentPassword;
    }
    // Keep the dialog open when the server rejects the save (an invalid email address,
    // for example), so the edits can be fixed.
    updateUser.mutate(newUserData, {
      onSuccess: () =>
        startFrom({ ...values, password: "", passwordConfirm: "", changePassword: false, currentPassword: "" }),
      onError: error => {
        if (error instanceof ApiError && error.serverCode === "reauthentication_required") {
          setMustSignInAgain(true);
          return;
        }
        reportUserSaveError(error);
      },
    });
  });

  return (
    <SettingsPageFrame header={<PageHeader title={t("settings.profile")} />}>
      <Stack>
        <SettingsCard>
          {/* One heading per card: the avatar and the name fields are the account */}
          <Title order={4} mb="md">
            {t("settings.account")}
          </Title>
          <ProfileAvatar
            userId={userSelfDetails.id}
            user={{
              username: userSelfDetails.username,
              first_name: form.values.first_name,
              last_name: form.values.last_name,
              avatar_url: userSelfDetails.avatar_url,
            }}
          />
          <SimpleGrid cols={{ base: 1, sm: 3 }} mt="xl">
            <TextInput
              label={t("settings.firstname")}
              placeholder={t("settings.firstnameplaceholder")}
              {...form.getInputProps("first_name")}
            />
            <TextInput
              label={t("settings.lastname")}
              placeholder={t("settings.lastnameplaceholder")}
              {...form.getInputProps("last_name")}
            />
            <TextInput
              label={t("settings.email")}
              placeholder={t("settings.emailplaceholder")}
              {...form.getInputProps("email")}
            />
          </SimpleGrid>
        </SettingsCard>

        <SettingsCard>
          <PasswordEntry form={form} asHeading />
          {needsCurrentPassword ? (
            <PasswordInput
              mt="sm"
              label={t("settings.password.currentpassword")}
              description={t("settings.password.currentpassworddescription")}
              name="current_password"
              autoComplete="current-password"
              required
              {...form.getInputProps("currentPassword")}
            />
          ) : null}
          {mustSignInAgain ? (
            <Alert mt="sm" variant="light" title={t("settings.password.signinagaintitle")} data-testid="sign-in-again">
              <Text size="sm">{t("settings.password.signinagaindescription")}</Text>
              <Group mt="sm">
                {(ssoConfig?.providers ?? []).map(provider => (
                  <Button key={provider.id} component="a" href={provider.login_url} variant="light">
                    {(ssoConfig?.providers.length ?? 0) > 1
                      ? t("settings.password.signinagainwith", { provider: provider.name })
                      : t("settings.password.signinagain")}
                  </Button>
                ))}
              </Group>
            </Alert>
          ) : null}
        </SettingsCard>

        <AskEachTimeCard user={userSelfDetails} />

        <SettingsCard>
          <Title order={4} mb={10}>
            {t("settings.appearance")}
          </Title>

          <Radio.Group
            label={t("settings.public_sharing")}
            value={form.values.public_sharing ? "1" : "0"}
            onChange={value => form.setFieldValue("public_sharing", value === "1")}
            mb={10}
          >
            <Group mt="xs">
              <Radio value="1" label={t("settings.on")} />
              <Radio value="0" label={t("settings.off")} />
            </Group>
          </Radio.Group>

          {auth?.access?.is_admin ? <ScanDirectoryField path={userSelfDetails.scan_directory ?? ""} /> : null}

          <Group align="end" mb={10} mt={10}>
            <Select
              label={t("settings.language")}
              description={t("settings.languagedescription")}
              placeholder={t("settings.language")}
              onChange={value => i18n.changeLanguage(value ?? "en")}
              searchable
              allowDeselect={false}
              maxDropdownHeight={280}
              // The detector stores the browser's code as is ("en-US", "de-DE"), which matches no
              // option; resolvedLanguage is the bundle actually in use ("en", "de", "pt_BR").
              value={i18n.resolvedLanguage ?? "en"}
              data={LANGUAGE_OPTIONS.map(({ value, label }) => ({ value, label: t(label) }))}
            />
            <Button component="a" href="https://hosted.weblate.org/engage/librephotos/" target="_blank" variant="light">
              {t("settings.helptranslating")}
            </Button>
          </Group>
        </SettingsCard>
        <SaveChangesDialog
          opened={isEdited}
          saving={updateUser.isPending}
          onSave={() => save()}
          // Back to the stored profile, the password fields locked and empty (#2197).
          onCancel={() => form.reset()}
        />
      </Stack>
    </SettingsPageFrame>
  );
}
