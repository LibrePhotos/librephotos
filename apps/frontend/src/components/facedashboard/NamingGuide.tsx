import { Button, List, Stack, Title } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { STORAGE_KEYS, useStoredState } from "../../util/storage";
import { Panel } from "../common/surfaces/Panel";

export function useNamingGuide() {
  const [read, setRead] = useStoredState(STORAGE_KEYS.facesGuideRead, z.boolean(), false);
  return { shown: !read, show: () => setRead(() => false), hide: () => setRead(() => true) };
}

export function NamingGuide({ onClose }: Readonly<{ onClose: () => void }>) {
  const { t } = useTranslation();
  return (
    <Panel p="md" role="region" aria-label={t("facesdashboard.guide.title")}>
      <Stack gap="xs" align="flex-start">
        <Title order={2} size="h5">
          {t("facesdashboard.guide.title")}
        </Title>
        <List type="ordered" size="sm" spacing={4}>
          <List.Item>{t("facesdashboard.guide.name", { button: t("facesdashboard.addname") })}</List.Item>
          <List.Item>{t("facesdashboard.guide.find", { button: t("facesdashboard.train") })}</List.Item>
          <List.Item>{t("facesdashboard.guide.check", { tab: t("settings.inferred") })}</List.Item>
        </List>
        <Button variant="default" size="xs" onClick={onClose}>
          {t("facesdashboard.guide.close")}
        </Button>
      </Stack>
    </Panel>
  );
}
