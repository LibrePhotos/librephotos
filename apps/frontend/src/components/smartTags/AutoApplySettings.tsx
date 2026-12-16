import type { SmartTag } from "@librephotos/api-client";
import { SegmentedControl, Stack, Switch, Text } from "@mantine/core";
import type { TFunction } from "i18next";
import React from "react";
import { useTranslation } from "react-i18next";
import { useUpdateSmartTagMutation } from "../../api_client/tags/hooks";
import { Panel } from "../common/surfaces/Panel";
import { STRICTNESS, strictnessOf } from "./strictness";

function readiness(t: TFunction, smart: SmartTag): string {
  if (smart.examples < smart.min_examples) {
    return t("smarttag.needsexamples", { count: smart.min_examples, examples: smart.examples });
  }
  return smart.rejections > 0 ? t("smarttag.autoapplyhelp") : t("smarttag.needsanswers");
}

export function AutoApplySettings({ tagId, smart }: Readonly<{ tagId: string; smart: SmartTag }>) {
  const { t } = useTranslation();
  const update = useUpdateSmartTagMutation(tagId);
  const ready = smart.examples >= smart.min_examples && smart.rejections > 0;
  return (
    <Panel p="md">
      <Stack gap="sm">
        <Switch
          checked={smart.auto_apply}
          disabled={!ready || update.isPending}
          onChange={event => update.mutate({ auto_apply: event.currentTarget.checked })}
          label={t("smarttag.autoapply")}
          description={readiness(t, smart)}
        />
        {smart.auto_apply && (
          <SegmentedControl
            fullWidth
            value={strictnessOf(smart.threshold)}
            disabled={update.isPending}
            onChange={value => {
              const level = STRICTNESS.find(entry => entry.key === value);
              if (level) update.mutate({ threshold: level.threshold });
            }}
            data={STRICTNESS.map(entry => ({ value: entry.key, label: t(`smarttag.strictness.${entry.key}`) }))}
          />
        )}
        {smart.automatic > 0 && (
          <Text size="xs" c="dimmed">
            {t("smarttag.automatic", { count: smart.automatic })}
          </Text>
        )}
      </Stack>
    </Panel>
  );
}
