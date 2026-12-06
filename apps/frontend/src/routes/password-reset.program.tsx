import { createFileRoute, Navigate } from "@tanstack/react-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLoginMutation } from "../api_client/auth";
import { forgetWindowReset, readWindowReset } from "../util/storage";
import { NewPassword, useToSignInPage } from "./-NewPassword";

export const Route = createFileRoute("/password-reset/program")({
  component: WindowResetPage,
});

function WindowResetPage(): React.JSX.Element {
  const { t } = useTranslation();
  const toSignInPage = useToSignInPage();
  const { mutate: signIn, isPending } = useLoginMutation();
  const [reset] = useState(readWindowReset);
  const [uid, token] = reset?.split(".") ?? [];

  if (uid === undefined || token === undefined) return <Navigate to="/login" replace />;
  return (
    <NewPassword
      uid={uid}
      token={token}
      description={t("ownwindow.reset_text")}
      isBusy={isPending}
      onReset={(username, password) => {
        forgetWindowReset();
        if (username === undefined) toSignInPage();
        else signIn({ username, password }, { onError: toSignInPage });
      }}
    />
  );
}
