import { Navigate } from "@tanstack/react-router";
import React from "react";
import { useIsAuthenticatedQuery, useOwnComputerQuery } from "../../api_client/auth";
import { useInstallation } from "../setup/useInstallation";
import { LoginForm } from "./LoginForm";
import { OwnWindowCard } from "./OwnWindowCard";
import { useOpenKeyEntry } from "./useOpenKeyEntry";

type Props = Readonly<{ redirect?: string }>;

export function SignIn({ redirect }: Props) {
  const { data: isAuthenticated } = useIsAuthenticatedQuery();
  const { kind, isThisComputer } = useInstallation();
  const { data: own, isLoading } = useOwnComputerQuery({ enabled: isThisComputer });
  const isEntering = useOpenKeyEntry();

  if (isAuthenticated) return <Navigate to="." href={redirect ?? "/"} replace />;
  if (isEntering || isLoading) return null;
  if (own?.entry === "window") return <OwnWindowCard page="photos" />;
  if (own?.entry === "password_first") return <OwnWindowCard page="password" />;
  const elsewhere = kind === "server" || isThisComputer ? "server" : "other_device";
  return <LoginForm redirect={redirect} forgotten={own?.here ? "here" : elsewhere} />;
}
