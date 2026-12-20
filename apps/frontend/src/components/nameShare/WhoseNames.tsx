import type { NameShareGroup } from "@librephotos/api-client";
import { Anchor, Chip, Group, Input, Radio, Stack, Text } from "@mantine/core";
import type { UseFormReturnType } from "@mantine/form";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { isWhoseNames, type ShareNamesValues } from "./nameChoice";

type Props = Readonly<{
  form: UseFormReturnType<ShareNamesValues>;
  groups: readonly NameShareGroup[] | undefined;
}>;

export function WhoseNames({ form, groups }: Props) {
  const { t } = useTranslation();
  if (groups?.length === 0) {
    return (
      <Input.Wrapper label={t("nameSharing.whose")} labelElement="div">
        <Text size="sm">{t("nameSharing.everyoneNamed")}</Text>
        <Anchor size="sm" renderRoot={props => <Link to="/album/persons" {...props} />}>
          {t("nameSharing.makeGroup")}
        </Anchor>
      </Input.Wrapper>
    );
  }
  return (
    <Stack gap="sm">
      <Radio.Group
        label={t("nameSharing.whose")}
        value={form.values.whose}
        onChange={value => {
          if (isWhoseNames(value)) form.setFieldValue("whose", value);
        }}
      >
        <Group gap="lg" mt={8}>
          <Radio value="everyone" label={t("facesdashboard.everyone")} />
          <Radio value="groups" label={t("persongroups.title")} />
        </Group>
      </Radio.Group>
      {form.values.whose === "groups" && (
        <Input.Wrapper error={form.errors.groupIds}>
          <Chip.Group multiple value={form.values.groupIds} onChange={ids => form.setFieldValue("groupIds", ids)}>
            <Group gap={6} role="group" aria-label={t("persongroups.title")}>
              {(groups ?? []).map(group => (
                <Chip key={group.id} value={String(group.id)} size="sm">
                  {group.name}
                </Chip>
              ))}
            </Group>
          </Chip.Group>
        </Input.Wrapper>
      )}
    </Stack>
  );
}
