import type { OtherDevices, User } from "@librephotos/api-client";
import { Stack, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useOtherDevicesQuery } from "../../api_client/auth";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks";
import { ErrorState } from "../common/ErrorState";
import { PageLoader } from "../common/PageLoader";
import { useListFailure } from "../common/useListFailure";
import { PageHeader } from "../PageHeader";
import { SettingsCard } from "../settings/SettingsCard";
import { SettingsPageFrame } from "../SettingsPageFrame";
import { isLoopbackName } from "../setup/useInstallation";
import { ConnectCard, Trouble } from "./ConnectCard";
import { KeepToThisComputer } from "./KeepToThisComputer";
import { LetOthersInCard } from "./LetOthersInCard";
import { PhoneBackupCard } from "./PhoneBackupCard";

type Props = Readonly<{ devices: OtherDevices; user: User }>;
type ServerProps = Readonly<{ needsPassword: boolean; user: User }>;

function ServerAddress({ needsPassword, user }: ServerProps) {
  const { t } = useTranslation();
  const address = window.location.origin;
  if (!isLoopbackName(window.location.hostname)) {
    return (
      <>
        <ConnectCard address={address} user={user} needsPassword={needsPassword} />
        <PhoneBackupCard address={address} user={user} />
      </>
    );
  }
  return (
    <SettingsCard>
      <Text>{t("setup.devices_server_here", { host: window.location.hostname })}</Text>
    </SettingsCard>
  );
}

function OpenToOthers({ devices, user }: Props) {
  return (
    <>
      <ConnectCard address={devices.address} user={user} needsPassword={devices.needs_password} isOwnComputer />
      {devices.address === null ? null : (
        <>
          <PhoneBackupCard address={devices.address} user={user} />
          <Trouble />
        </>
      )}
    </>
  );
}

function DevicesContent({ devices, user }: Props) {
  const { t } = useTranslation();
  if (devices.state === "server") return <ServerAddress needsPassword={devices.needs_password} user={user} />;
  if (devices.state === "this_computer" && devices.can_change) {
    return (
      <>
        <Text>{t("devices.backup_first")}</Text>
        <LetOthersInCard needsPassword={devices.needs_password} user={user} />
      </>
    );
  }
  return (
    <Stack>
      {devices.state === "this_computer" ? (
        <SettingsCard>
          <Text>{t("devices.now_here")}</Text>
        </SettingsCard>
      ) : (
        <OpenToOthers devices={devices} user={user} />
      )}
      {devices.state === "home_network" && devices.can_change ? (
        <KeepToThisComputer />
      ) : (
        <Text size="sm" c="dimmed">
          {devices.state === "given" ? t("devices.given") : t("devices.change_elsewhere")}
        </Text>
      )}
    </Stack>
  );
}

function AdminDevices({ user }: Readonly<{ user: User }>) {
  const query = useOtherDevicesQuery({ enabled: true });
  const failure = useListFailure(query);
  if (failure) return <ErrorState failure={failure} />;
  return query.data ? <DevicesContent devices={query.data} user={user} /> : <PageLoader />;
}

function Devices({ user }: Readonly<{ user: User }>) {
  if (user.is_superuser) return <AdminDevices user={user} />;
  return <ServerAddress needsPassword={user.has_password === false} user={user} />;
}

export function OtherDevicesPage() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUserSelfDetailsQuery();
  if (!user) return <PageLoader />;
  return (
    <SettingsPageFrame header={<PageHeader title={t("devices.title")} />}>
      <Devices user={user} />
    </SettingsPageFrame>
  );
}
