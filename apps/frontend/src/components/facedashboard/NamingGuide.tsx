import { Button, List, Stack, Title } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import React from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { STORAGE_KEYS, useStoredState } from "../../util/storage";
import { Panel } from "../common/surfaces/Panel";
import { useCompactToolbar } from "../common/useCompactToolbar";
import { isNamedPerson } from "./faceActionRules";
import type { FacesTabLists } from "./facesCounters";
import { isUnknownGroup } from "./facesTab";
import type { FacesTab } from "./facesTab";
import { isSharedName } from "./sharedNameGroups";

export type NamesFromOthers = "loading" | "waiting" | "none";

export function useNamingGuide() {
  const [read, setRead] = useStoredState(STORAGE_KEYS.facesGuideRead, z.boolean(), false);
  const [asked, { open: ask, close: leave }] = useDisclosure(false);
  return {
    shownBeside: (names: NamesFromOthers) => asked || (!read && names === "none"),
    show: ask,
    hide: () => {
      leave();
      setRead(() => true);
    },
  };
}

type Props = Readonly<{ activeTab: FacesTab; lists: FacesTabLists; onClose: () => void }>;

function NamingStep({ activeTab, lists }: Omit<Props, "onClose">) {
  const { t } = useTranslation();
  const hasUnknown = lists.unknown.length > 0;
  const hasGroups = lists.inferred.some(
    group => !isNamedPerson(group) && !isSharedName(group) && !isUnknownGroup(group)
  );
  if (hasGroups && !(hasUnknown && activeTab === "unknown")) {
    return (
      <List.Item>
        {t("facesdashboard.guide.namegroup", { tab: t("settings.inferred"), button: t("facesdashboard.addname") })}
      </List.Item>
    );
  }
  if (hasUnknown) {
    return (
      <List.Item>
        {t("facesdashboard.guide.nameface", {
          tab: t("settings.unknown"),
          button: t("facesdashboard.labelas"),
        })}
      </List.Item>
    );
  }
  return null;
}

export function NamingGuide({ activeTab, lists, onClose }: Props) {
  const { t } = useTranslation();
  const compact = useCompactToolbar();
  return (
    <Panel p="md" role="region" aria-label={t("facesdashboard.guide.title")}>
      <Stack gap="xs" align="flex-start">
        <Title order={2} size="h5">
          {t("facesdashboard.guide.title")}
        </Title>
        <List type="ordered" size="sm" spacing={4}>
          <NamingStep activeTab={activeTab} lists={lists} />
          <List.Item>
            {t("facesdashboard.guide.find", {
              button: t(compact ? "facesdashboard.trainshort" : "facesdashboard.train"),
            })}
          </List.Item>
          <List.Item>{t("facesdashboard.guide.checkanswers", { tab: t("settings.inferred") })}</List.Item>
        </List>
        <Button variant="default" size="xs" onClick={onClose}>
          {t("facesdashboard.guide.close")}
        </Button>
      </Stack>
    </Panel>
  );
}
