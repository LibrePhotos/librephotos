import { Anchor, Button, PasswordInput, Stack } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { useNavigate } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { useConfirmPasswordResetMutation } from "../api_client/auth";
import { passwordResetError } from "../api_client/auth/passwordResetErrors";
import { AuthCard } from "../components/auth/AuthCard";
import { notification } from "../service/notifications";
import { makeNewPasswordSchema } from "./-passwordReset.schema";

type Props = Readonly<{
  uid: string;
  token: string;
  description?: string;
  isBusy?: boolean;
  onReset: (username: string | undefined, password: string) => void;
}>;

export function useToSignInPage(): () => void {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return () => {
    notification.success(t("passwordreset.success"));
    void navigate({ to: "/login" });
  };
}

export function NewPassword({ uid, token, description, isBusy = false, onReset }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const { mutate: confirmReset, isPending } = useConfirmPasswordResetMutation({ reportsErrors: true });

  const form = useForm({
    initialValues: { password: "", passwordConfirm: "" },
    validate: schemaResolver(makeNewPasswordSchema(t), { sync: true }),
  });

  function onSubmit({ password }: typeof form.values): void {
    confirmReset(
      { uid, token, new_password: password },
      {
        onSuccess: ({ username }) => onReset(username, password),
        onError: error => {
          const reason = passwordResetError(error);
          if (reason.kind === "weakPassword") {
            form.setFieldError("password", reason.message);
            return;
          }
          if (reason.kind === "reported") {
            return;
          }
          notification.error(
            t(reason.kind === "invalidLink" ? "passwordreset.errorinvalidlink" : "passwordreset.errorgeneric")
          );
        },
      }
    );
  }

  return (
    <AuthCard
      title={t("passwordreset.choosetitle")}
      description={description}
      links={<Anchor href="/login">{t("passwordreset.backtologin")}</Anchor>}
    >
      <form onSubmit={form.onSubmit(onSubmit)}>
        <Stack>
          <PasswordInput
            required
            label={t("passwordreset.newpasswordplaceholder")}
            name="password"
            autoComplete="new-password"
            {...form.getInputProps("password")}
          />
          <PasswordInput
            required
            label={t("passwordreset.confirmpasswordplaceholder")}
            name="passwordConfirm"
            autoComplete="new-password"
            {...form.getInputProps("passwordConfirm")}
          />
          <Button loading={isPending || isBusy} type="submit" fullWidth>
            {t("passwordreset.setpassword")}
          </Button>
        </Stack>
      </form>
    </AuthCard>
  );
}
