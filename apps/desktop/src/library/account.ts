import { endpoints, forUser, type User } from "@librephotos/api-client/core";
import { useEffect, useSyncExternalStore } from "react";
import { t } from "../i18n";
import { inTauri, remoteMediaUrl } from "../ipc";
import { serverCall } from "../server/errors";
import { client, onSessionChange, serverUrl, signedInUser } from "../server/session";

export type SsoChoice = { url: string; label: string; providers: { id: string; name: string }[] };

export function ssoButtonLabel(choice: SsoChoice, provider: { name: string }): string {
  return choice.providers.length > 1 ? provider.name : choice.label || t("login.sso.button");
}

export function unfinishedUploads(status: { uploads: readonly unknown[]; counts: { wanted: number } }): number {
  return status.uploads.length > 0 ? Math.max(status.uploads.length, status.counts.wanted) : 0;
}

export type AccountProfile = { key: string; username: string; name: string; avatar: string | null };

type Profile = Pick<User, "username" | "first_name" | "last_name" | "avatar_url">;

export function displayName(user: Pick<Profile, "username" | "first_name" | "last_name">): string {
  const full = [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
  return full || user.username;
}

export function avatarSource(server: string, avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl) return null;
  const absolute = /^https?:\/\//.test(avatarUrl) ? avatarUrl : `${server.replace(/\/+$/, "")}${avatarUrl}`;
  return absolute.startsWith(`${server.replace(/\/+$/, "")}/media/avatars/`) ? remoteMediaUrl(absolute) : null;
}

export function profileOf(key: string, server: string, user: Profile): AccountProfile {
  return { key, username: user.username, name: displayName(user), avatar: avatarSource(server, user.avatar_url) };
}

function accountKey(): string | null {
  const server = serverUrl();
  const userId = signedInUser();
  return server === null || userId === null ? null : `${server}|${userId}`;
}

let profile: AccountProfile | null = null;
let asking: string | null = null;
const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const stop = onSessionChange(listener);
  return () => {
    listeners.delete(listener);
    stop();
  };
}

function current(): AccountProfile | null {
  const key = accountKey();
  return profile !== null && profile.key === key ? profile : null;
}

export async function refreshAccount(): Promise<void> {
  const key = accountKey();
  const server = serverUrl();
  const userId = signedInUser();
  if (!inTauri || key === null || server === null || userId === null || asking === key) return;
  asking = key;
  try {
    const user = await serverCall(() => endpoints.fetchUserSelfDetails(forUser(client, userId), userId));
    if (accountKey() !== key) return;
    profile = profileOf(key, server, user);
    changed();
  } catch {
    return;
  } finally {
    if (asking === key) asking = null;
  }
}

export function useAccount(): AccountProfile | null {
  const account = useSyncExternalStore(subscribe, current);
  const key = useSyncExternalStore(subscribe, accountKey);
  useEffect(() => {
    if (key !== null) void refreshAccount();
  }, [key]);
  return account;
}
