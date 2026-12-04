import { Anchor, Button, PasswordInput, Stack } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { useConfirmPasswordResetMutation, useLoginMutation } from "../api_client/auth";
import { passwordResetError } from "../api_client/auth/passwordResetErrors";
import { AuthCard } from "../components/auth/AuthCard";
import { notification } from "../service/notifications";
import { makeNewPasswordSchema } from "./-passwordReset.schema";

export const Route = createFileRoute("/password-reset/confirm/$uid/$token")({
  component: PasswordResetConfirmPage,
  validateSearch: (search: Record<string, unknown>): { program?: true } => ({
    program: search.program === true ? true : undefined,
  }),
});

function PasswordResetConfirmPage(): React.JSX.Element {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { uid, token } = Route.useParams();
  const { program } = Route.useSearch();
  const { mutate: signIn, isPending: isSigningIn } = useLoginMutation();
  const { mutate: confirmReset, isPending: isResetting } = useConfirmPasswordResetMutation({ reportsErrors: true });

  const form = useForm({
    initialValues: { password: "", passwordConfirm: "" },
    validate: schemaResolver(makeNewPasswordSchema(t), { sync: true }),
  });

  function onSubmit({ password }: typeof form.values): void {
    confirmReset(
      { uid, token, new_password: password },
      {
        onSuccess: ({ username }) => {
          const toSignInPage = () => {
            notification.success(t("passwordreset.success"));
            void navigate({ to: "/login" });
          };
          if (program && username !== undefined) signIn({ username, password }, { onError: toSignInPage });
          else toSignInPage();
        },
        onError: error => {
          const reason = passwordResetError(error);
          // A password the validators refuse leaves the link usable: say what
          // is wrong at the field instead of sending the user for a new link.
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
      description={program ? t("ownwindow.reset_text") : undefined}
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
          <Button loading={isResetting || isSigningIn} type="submit" fullWidth>
            {t("passwordreset.setpassword")}
          </Button>
        </Stack>
      </form>
    </AuthCard>
  );
}
