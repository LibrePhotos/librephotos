import { createFileRoute } from "@tanstack/react-router";
import React from "react";
import { NewPassword, useToSignInPage } from "./-NewPassword";

export const Route = createFileRoute("/password-reset/confirm/$uid/$token")({
  component: PasswordResetConfirmPage,
});

function PasswordResetConfirmPage(): React.JSX.Element {
  const { uid, token } = Route.useParams();
  const toSignInPage = useToSignInPage();
  return <NewPassword uid={uid} token={token} onReset={toSignInPage} />;
}
