import type { User } from "@librephotos/api-client";
import { Anchor, Button, Group, Stack, Text } from "@mantine/core";
import { IconAppWindow, IconDeviceMobile, IconKey, IconSearch, IconSettings, IconUsers } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import React from "react";
import { useTranslation } from "react-i18next";
import { DOCUMENTATION_LINK } from "../../uiConstants";
import { userDisplayName } from "../common/UserAvatar";
import { ADMIN_SECTIONS } from "../settings/sectionIds";
import classes from "./FirstTimeSetup.module.css";
import type { SetupGoal } from "./setupGoal";
import { isLoopbackName, useInstallation, type InstallationPlace } from "./useInstallation";

type Props = Readonly<{
  user: User | undefined;
  goal: SetupGoal;
  isReading: boolean;
  onOpen: () => void;
  onLeave: () => void;
}>;

type HintProps = Readonly<{
  icon: typeof IconSearch;
  title: string;
  children: React.ReactNode;
}>;

const OTHER_DEVICES = {
  windows_installed: `${DOCUMENTATION_LINK}/docs/installation/windows-standalone#other-devices`,
  windows_zip: `${DOCUMENTATION_LINK}/docs/installation/windows-standalone#other-devices`,
  macos: `${DOCUMENTATION_LINK}/docs/installation/macos#other-devices`,
} as const;

function Hint({ icon: Icon, title, children }: HintProps) {
  return (
    <Group wrap="nowrap" align="flex-start" gap="md">
      <Icon size={24} className={classes.goalIcon} aria-hidden />
      <div className={classes.goalText}>
        <Text fw={600}>{title}</Text>
        <Text size="sm">{children}</Text>
      </div>
    </Group>
  );
}

function openAgain(t: TFunction, { kind, isThisComputer }: InstallationPlace): string {
  if (kind === "server" || !isThisComputer) return t("setup.reopen_server", { address: window.location.origin });
  return t(`setup.reopen_${kind}`);
}

function signInNames(t: TFunction, user: User): string {
  const name = userDisplayName(user);
  return name.toLowerCase() === user.username
    ? t("setup.sign_in_name", { name })
    : t("setup.sign_in_names", { name, username: user.username });
}

function OtherDevices({ kind, isThisComputer }: InstallationPlace) {
  const { t } = useTranslation();
  if (kind !== "server" && isThisComputer) {
    return (
      <>
        {t("setup.devices_desktop")}{" "}
        <Anchor href={OTHER_DEVICES[kind]} target="_blank" rel="noreferrer" inherit>
          {t("setup.devices_desktop_link")}
        </Anchor>
      </>
    );
  }
  return isLoopbackName(window.location.hostname)
    ? t("setup.devices_server_here", { host: window.location.hostname })
    : t("setup.devices_server", { address: window.location.origin });
}

export function SetupEnd({ user, goal, isReading, onOpen, onLeave }: Props) {
  const { t } = useTranslation();
  const place = useInstallation();
  return (
    <Stack gap="lg">
      <Hint icon={IconSearch} title={t("setup.search_title")}>
        {t("setup.search_text")}
      </Hint>
      <Hint icon={IconAppWindow} title={t("setup.reopen_title")}>
        {openAgain(t, place)}
      </Hint>
      {user ? (
        <Hint icon={IconKey} title={t("setup.sign_in_title")}>
          {signInNames(t, user)}
        </Hint>
      ) : null}
      {goal === "find" ? null : (
        <Hint icon={IconDeviceMobile} title={t("setup.devices_title")}>
          <OtherDevices {...place} />
        </Hint>
      )}
      {goal === "family" ? (
        <Hint icon={IconUsers} title={t("setup.family_title")}>
          <Anchor component={Link} to="/admin" hash={ADMIN_SECTIONS.users} onClick={onLeave} inherit>
            {t("setup.family_text")}
          </Anchor>
        </Hint>
      ) : null}
      {place.kind === "server" ? (
        <Hint icon={IconSettings} title={t("setup.settings_title")}>
          <Anchor component={Link} to="/admin" onClick={onLeave} inherit>
            {t("setup.settings_text")}
          </Anchor>
        </Hint>
      ) : null}
      <Button fullWidth onClick={onOpen}>
        {isReading ? t("setup.open_photos") : t("setup.open_app")}
      </Button>
    </Stack>
  );
}
