import { Navigate } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { useIsAuthenticatedQuery, useOwnComputerQuery } from "../../api_client/auth";
import { useInstallation } from "../setup/useInstallation";
import { AuthCard } from "./AuthCard";
import { LoginForm } from "./LoginForm";
import { OwnerCheckStatus } from "./OwnerCheckStatus";
import { OwnWindowCard } from "./OwnWindowCard";
import { useOpenKeyEntry } from "./useOpenKeyEntry";

type Props = Readonly<{ redirect?: string }>;

function AskingCard() {
  const { t } = useTranslation();
  return (
    <AuthCard title={t("ownwindow.photos_title")}>
      <OwnerCheckStatus ta="center" isAsking refusal={null} />
    </AuthCard>
  );
}

export function SignIn({ redirect }: Props) {
  const { data: isAuthenticated } = useIsAuthenticatedQuery();
  const { kind, isThisComputer } = useInstallation();
  const { data: own, isLoading } = useOwnComputerQuery({ enabled: isThisComputer });
  const { isEntering, refusal } = useOpenKeyEntry();

  if (isAuthenticated) return <Navigate to="." href={redirect ?? "/"} replace />;
  if (isLoading) return null;
  if (isEntering) return own?.asks ? <AskingCard /> : null;
  if (own?.entry === "window") return <OwnWindowCard page="photos" asks={own.asks} refusal={refusal} />;
  if (own?.entry === "password_first") return <OwnWindowCard page="password" />;
  const elsewhere = kind === "server" || isThisComputer ? "server" : "other_device";
  return <LoginForm redirect={redirect} forgotten={own?.here ? "here" : elsewhere} />;
}
