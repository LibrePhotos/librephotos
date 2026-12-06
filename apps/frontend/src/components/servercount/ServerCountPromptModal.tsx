import { Anchor, Button, Group, Modal, Stack, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { PRIVACY_POLICY_LINK } from "../../uiConstants";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { modalTitleStyles } from "../modals/modalTitleStyles";
import { useSaveSiteSettings } from "../settings/useSaveSiteSettings";

export function ServerCountPromptModal() {
  const { t } = useTranslation();
  const save = useSaveSiteSettings();
  const close = () => save({ update_check_count_asked: true });

  return (
    <Modal opened onClose={close} title={t("servercount.title")} size={DIALOG_SIZE.sm} styles={modalTitleStyles}>
      <Stack gap="md">
        <Text fz="sm">{t("servercount.why")}</Text>
        <Text fz="sm">{t("servercount.what")}</Text>
        <Anchor href={PRIVACY_POLICY_LINK} target="_blank" rel="noreferrer" fz="sm">
          {t("servercount.privacy")}
        </Anchor>
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={() => save({ update_check_count: false })}>
            {t("servercount.no")}
          </Button>
          <Button onClick={() => save({ update_check_count: true })}>{t("servercount.yes")}</Button>
        </Group>
        <Text fz="xs" c="dimmed">
          {t("servercount.later")}
        </Text>
      </Stack>
    </Modal>
  );
}
