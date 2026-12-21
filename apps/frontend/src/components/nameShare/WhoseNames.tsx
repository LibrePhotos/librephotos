import type { NameShareGroup, PersonGroup } from "@librephotos/api-client";
import { Button, Chip, Group, Input, Radio, Stack } from "@mantine/core";
import type { UseFormReturnType } from "@mantine/form";
import { IconPlus } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { useFocusOnMount } from "../facedashboard/hooks/useFocusOnMount";
import { isWhoseNames, type ShareNamesValues } from "./nameChoice";
import classes from "./ShareNames.module.css";

type Props = Readonly<{
  form: UseFormReturnType<ShareNamesValues>;
  groups: readonly (NameShareGroup & Partial<Pick<PersonGroup, "person_count">>)[];
  onNewGroup: () => void;
  backFromNewGroup: boolean;
  onFocused: () => void;
}>;

export function WhoseNames({ form, groups, onNewGroup, backFromNewGroup, onFocused }: Props) {
  const { t } = useTranslation();
  const { whose, groupIds } = form.values;
  const newGroup = useFocusOnMount<HTMLButtonElement>(backFromNewGroup, onFocused);
  return (
    <Stack gap="sm">
      <Radio.Group
        label={t("nameSharing.whose")}
        description={t("nameSharing.needsPhotos")}
        value={whose}
        onChange={value => {
          if (isWhoseNames(value)) form.setFieldValue("whose", value);
        }}
      >
        <Group gap="lg" mt={8}>
          <Radio value="everyone" label={t("facesdashboard.everyone")} />
          <Radio value="groups" label={t("persongroups.title")} />
        </Group>
      </Radio.Group>
      {whose === "groups" && (
        <Input.Wrapper error={form.errors.groupIds}>
          <Chip.Group multiple value={groupIds} onChange={ids => form.setFieldValue("groupIds", ids)}>
            <Group gap={6} role="group" aria-label={t("persongroups.title")}>
              {groups.map(({ id, name, person_count: people }) => (
                <Chip
                  key={id}
                  value={String(id)}
                  size="sm"
                  classNames={{ label: classes.group }}
                  disabled={people === 0 && !groupIds.includes(String(id))}
                >
                  {name}
                  {people !== undefined && <span className={classes.people}>{people}</span>}
                </Chip>
              ))}
              <Button
                ref={newGroup}
                variant="subtle"
                size="compact-sm"
                leftSection={<IconPlus size={ICON_SIZE.inline} aria-hidden />}
                onClick={onNewGroup}
              >
                {t("persongroups.new")}
              </Button>
            </Group>
          </Chip.Group>
        </Input.Wrapper>
      )}
    </Stack>
  );
}
