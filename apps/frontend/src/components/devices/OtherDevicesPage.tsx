import type { OtherDevices, User } from "@librephotos/api-client";
import { Stack, Text } from "@mantine/core";
import { IconLock } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { useOtherDevicesQuery } from "../../api_client/auth";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks";
import { EmptyState } from "../common/EmptyState";
import { ErrorState } from "../common/ErrorState";
import { PageLoader } from "../common/PageLoader";
import { useListFailure } from "../common/useListFailure";
import { PageHeader } from "../PageHeader";
import { SettingsCard } from "../settings/SettingsCard";
import { SettingsPageFrame } from "../SettingsPageFrame";
import { isLoopbackName } from "../setup/useInstallation";
import { ConnectCard } from "./ConnectCard";
import { KeepToThisComputer } from "./KeepToThisComputer";
import { LetOthersInCard } from "./LetOthersInCard";

type Props = Readonly<{ devices: OtherDevices; user: User }>;

function ServerAddress({ devices, user }: Props) {
  const { t } = useTranslation();
  if (!isLoopbackName(window.location.hostname)) {
    return <ConnectCard address={window.location.origin} user={user} needsPassword={devices.needs_password} />;
  }
  return (
    <SettingsCard>
      <Text>{t("setup.devices_server_here", { host: window.location.hostname })}</Text>
    </SettingsCard>
  );
}

function DevicesContent({ devices, user }: Props) {
  const { t } = useTranslation();
  if (devices.state === "server") return <ServerAddress devices={devices} user={user} />;
  if (devices.state === "this_computer" && devices.can_change) {
    return <LetOthersInCard needsPassword={devices.needs_password} user={user} />;
  }
  return (
    <Stack>
      {devices.state === "this_computer" ? (
        <SettingsCard>
          <Text>{t("devices.now_here")}</Text>
        </SettingsCard>
      ) : (
        <ConnectCard address={devices.address} user={user} needsPassword={devices.needs_password} isOwnComputer />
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

export function OtherDevicesPage() {
  const { t } = useTranslation();
  const { data: user, isPending } = useCurrentUserSelfDetailsQuery();
  const query = useOtherDevicesQuery({ enabled: user?.is_superuser === true });
  const failure = useListFailure(query);

  if (isPending) return <PageLoader />;
  if (!user?.is_superuser) {
    return (
      <EmptyState
        icon={<IconLock size={40} />}
        title={t("adminarea.unauthorized")}
        description={t("adminarea.unauthorizeddescription")}
        actionLabel={t("publicalbum.goHome")}
        actionLink="/"
      />
    );
  }
  return (
    <SettingsPageFrame header={<PageHeader title={t("devices.title")} />}>
      {failure ? <ErrorState failure={failure} /> : null}
      {query.data ? <DevicesContent devices={query.data} user={user} /> : null}
      {query.isPending ? <PageLoader /> : null}
    </SettingsPageFrame>
  );
}
