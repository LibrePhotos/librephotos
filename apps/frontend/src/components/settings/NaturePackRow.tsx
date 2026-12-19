import type { SiteModelDownload } from "@librephotos/api-client";
import { ActionIcon, Badge, Button, Group, Menu, Stack, Text } from "@mantine/core";
import {
  IconCircleCheck as CircleCheck,
  IconDots as Dots,
  IconDownload as Download,
  IconLeaf as Leaf,
  IconLock as Lock,
} from "@tabler/icons-react";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRemoveNaturePackMutation } from "../../api_client/settings/hooks";
import { useFormatLocale } from "../../hooks/useFormatLocale";
import { formatFileSize } from "../../util/fileSize";
import { ConfirmModal } from "../modals/ConfirmModal";
import { FeatureModelStatus } from "./FeatureModelStatus";
import type { SiteFeatureState } from "./siteFeatures";
import { modelStatus } from "./siteFeatures";

type Props = Readonly<{
  state: SiteFeatureState;
  pending: boolean | undefined;
  download: SiteModelDownload | null | undefined;
  onChange: (enabled: boolean) => void;
}>;

function Installed({ onOff, onRemove }: Readonly<{ onOff: () => void; onRemove: () => void }>) {
  const { t } = useTranslation();
  return (
    <Group gap={4} wrap="nowrap">
      <CircleCheck size={14} color="var(--mantine-color-green-6)" aria-hidden />
      <Text fz="xs" c="dimmed">
        {t("sitesettings.naturepack_installed")}
      </Text>
      <Menu position="bottom-end">
        <Menu.Target>
          <ActionIcon variant="subtle" color="gray" size="sm" aria-label={t("sitesettings.naturepack_menu")}>
            <Dots size={16} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item onClick={onOff}>{t("sitesettings.naturepack_off")}</Menu.Item>
          <Menu.Item color="red" onClick={onRemove}>
            {t("sitesettings.naturepack_remove")}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
    </Group>
  );
}

function Action({ state, pending, download, onChange, onRemove }: Props & Readonly<{ onRemove: () => void }>) {
  const { t } = useTranslation();
  const locale = useFormatLocale();
  const enabled = pending ?? state.enabled;
  if (state.locked) {
    return (
      <Badge size="xs" variant="light" color="gray" leftSection={<Lock size={10} aria-hidden />}>
        {t("sitesettings.feature_locked")}
      </Badge>
    );
  }
  if (!enabled) {
    const size = state.download_size ?? 0;
    return (
      <Button
        size="compact-sm"
        variant="default"
        leftSection={state.model_ready ? undefined : <Download size={14} aria-hidden />}
        onClick={() => onChange(true)}
      >
        {state.model_ready ? t("sitesettings.naturepack_on") : formatFileSize(size, locale)}
      </Button>
    );
  }
  const status = modelStatus({ ...state, enabled }, download);
  if (status === "ready") {
    return <Installed onOff={() => onChange(false)} onRemove={onRemove} />;
  }
  return (
    <FeatureModelStatus
      status={status}
      download={download}
      onRetry={() => onChange(true)}
      retrying={pending === true}
    />
  );
}

export function NaturePackRow(props: Props) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const remove = useRemoveNaturePackMutation();
  return (
    <Group justify="space-between" wrap="nowrap" align="center" gap="sm">
      <Group gap="xs" wrap="nowrap" miw={0}>
        <Leaf size={18} aria-hidden />
        <Stack gap={0} miw={0}>
          <Text fz="sm">{t("sitesettings.naturepack")}</Text>
          <Text fz="xs" c="dimmed">
            {t("sitesettings.naturepack_description")}
          </Text>
        </Stack>
      </Group>
      <Action {...props} onRemove={() => setConfirming(true)} />
      <ConfirmModal
        opened={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => remove.mutate(undefined, { onSettled: () => setConfirming(false) })}
        title={t("sitesettings.naturepack_removetitle")}
        message={t("sitesettings.naturepack_removemessage")}
        confirmLabel={t("sitesettings.naturepack_remove")}
        confirmColor="red"
        loading={remove.isPending}
      />
    </Group>
  );
}
