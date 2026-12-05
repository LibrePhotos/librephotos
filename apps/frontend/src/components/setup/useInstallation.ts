import type { Installation } from "@librephotos/api-client";
import { useInstallationQuery } from "../../api_client/auth";

export type InstallationPlace = Readonly<{
  kind: Installation;
  isThisComputer: boolean;
}>;

export function isLoopbackName(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "[::1]" ||
    /^127\.\d+\.\d+\.\d+$/.test(hostname)
  );
}

export function useInstallation(): InstallationPlace {
  const { data: kind = "server" } = useInstallationQuery();
  return { kind, isThisComputer: kind !== "server" && isLoopbackName(window.location.hostname) };
}
