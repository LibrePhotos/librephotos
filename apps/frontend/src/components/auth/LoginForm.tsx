import { Button, Divider, PasswordInput, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import React from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useLoginMutation, useSsoConfigQuery } from "../../api_client/auth";
import { useGetSettingsQuery } from "../../api_client/settings";
import { DemoSignIn } from "../demo/DemoSignIn";
import { useDemoSite } from "../demo/useDemoSite";
import { AuthCard } from "./AuthCard";
import { ForgottenPassword, type ForgottenPasswordPlace } from "./ForgottenPassword";
import { LoginLinks } from "./LoginLinks";
import { RememberMeRow } from "./RememberMeRow";
import { SsoErrorAlert } from "./SsoErrorAlert";
import { useSavedPasswordKey } from "./useSavedPasswordKey";

type LoginFormProps = {
  /** Back to the page that sent the visitor here; already checked by the route's validateSearch. */
  redirect?: string;
  forgotten: ForgottenPasswordPlace;
};

export function LoginForm({ redirect, forgotten }: LoginFormProps): React.JSX.Element {
  const { t } = useTranslation();
  const { data: siteSettings } = useGetSettingsQuery();
  const { data: ssoConfig } = useSsoConfigQuery();
  const demo = useDemoSite();
  const usernameKey = useSavedPasswordKey();
  const passwordKey = useSavedPasswordKey();
  const { mutate: login, isPending: isLoading } = useLoginMutation({ redirectTo: redirect ?? "/" });
  const form = useForm({
    initialValues: {
      username: "",
      password: "",
      rememberMe: false,
    },
  });
  // An older server sends no day count and has no "Remember me".
  const rememberMeDays = siteSettings?.remember_me_days ?? 0;
  // "Forgot password?" only works when the server can send the mail.
  const forgotPassword = !!siteSettings?.email_configured;
  const signup = !!siteSettings?.allow_registration;
  const showsForgotten = siteSettings !== undefined && !demo && (forgotten === "here" || !forgotPassword);

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    login({
      username: form.values.username,
      password: form.values.password,
      // Only where the server offers it, so the body stays as it was elsewhere.
      ...(rememberMeDays > 0 ? { remember_me: form.values.rememberMe } : {}),
    });
  }

  return (
    <AuthCard
      title={t("login.signin")}
      links={forgotPassword || signup ? <LoginLinks forgotPassword={forgotPassword} signup={signup} /> : undefined}
    >
      <SsoErrorAlert />
      {demo && (
        <DemoSignIn
          demo={demo}
          loading={isLoading}
          onSignIn={credentials => login({ username: credentials.username, password: credentials.password })}
        />
      )}

      <form onSubmit={onSubmit}>
        <Stack>
          {/* The autocomplete tokens are what lets a password manager recognize
                    this pair as a sign-in and offer to remember it; without them the
                    browser is left guessing at a form the SPA mounted after load. */}
          <TextInput
            required
            label={t("login.nameorusername")}
            name="username"
            autoComplete="username"
            {...form.getInputProps("username")}
            {...usernameKey}
          />
          <PasswordInput
            required
            label={t("login.passwordplaceholder")}
            name="password"
            autoComplete="current-password"
            {...form.getInputProps("password")}
            {...passwordKey}
          />
          <RememberMeRow
            rememberMeDays={rememberMeDays}
            rememberMe={form.values.rememberMe}
            onRememberMeChange={checked => form.setFieldValue("rememberMe", checked)}
          />
          <Button type="submit" fullWidth loading={isLoading}>
            {t("login.signin")}
          </Button>
        </Stack>
      </form>
      {showsForgotten ? <ForgottenPassword place={forgotten} /> : null}

      {ssoConfig?.enabled && (
        <>
          <Divider label={t("login.sso.divider")} labelPosition="center" />
          <Stack gap="xs">
            {ssoConfig.providers.map(provider => (
              // A plain anchor, not a router link: the browser has to leave
              // the SPA and hit the backend to start the redirect to the IdP.
              <Button key={provider.id} component="a" href={provider.login_url} variant="light" fullWidth>
                {/* The configured label reads as one button ("Sign in with
                          Keycloak"); with several providers it stops being
                          descriptive, so name each one instead. */}
                {ssoConfig.providers.length > 1 ? provider.name : ssoConfig.label || t("login.sso.button")}
              </Button>
            ))}
          </Stack>
        </>
      )}
    </AuthCard>
  );
}
