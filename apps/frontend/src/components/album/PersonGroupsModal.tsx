import { Button, Checkbox, Divider, Group, Modal, ScrollArea, Stack, Text } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import {
  useCreatePersonGroupMutation,
  useFetchPersonGroupsQuery,
  useRefreshPersonGroups,
  useSetPersonGroupsMutation,
} from "../../api_client/albums/hooks";
import { ICON_SIZE } from "../../uiConstants";
import { ErrorState } from "../common/ErrorState";
import { PageLoader } from "../common/PageLoader";
import { useListFailure } from "../common/useListFailure";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { PersonGroupNameForm } from "./PersonGroupNameForm";
import { useChecklistSave } from "./useChecklistSave";

type GroupedPerson = Readonly<{ id: string; name: string; group_ids: readonly number[] }>;

type Props = Readonly<{
  opened: boolean;
  onClose: () => void;
  /** The person as the dialog opens (a People tile, or the person page). */
  person: GroupedPerson;
}>;

function Checklist({ person, onClose }: Omit<Props, "opened">) {
  const { t } = useTranslation();
  const groupsQuery = useFetchPersonGroupsQuery();
  const listFailure = useListFailure(groupsQuery);
  const setGroups = useSetPersonGroupsMutation();
  const refreshGroups = useRefreshPersonGroups(person.id);
  const createGroup = useCreatePersonGroupMutation({ reportsErrors: true });
  const { checked, toggle, add } = useChecklistSave(
    person.group_ids,
    ids => setGroups.mutateAsync({ personId: person.id, groupIds: ids }),
    refreshGroups
  );
  const groups = groupsQuery.data ?? [];

  const createAndAdd = async (name: string) => {
    const created = await createGroup.mutateAsync({ name });
    add(created.id);
  };

  if (listFailure) return <ErrorState failure={listFailure} compact />;
  if (groupsQuery.isLoading) return <PageLoader />;

  return (
    <Stack gap="sm">
      {groups.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t("persongroups.none")}
        </Text>
      ) : (
        <ScrollArea.Autosize mah={320} type="auto">
          <Stack gap="xs" role="group" aria-label={t("persongroups.title")}>
            {groups.map(group => (
              <Checkbox
                key={group.id}
                label={group.name}
                checked={checked.includes(group.id)}
                onChange={() => toggle(group.id)}
              />
            ))}
          </Stack>
        </ScrollArea.Autosize>
      )}
      <Divider />
      <PersonGroupNameForm
        existingNames={groups.map(group => group.name)}
        label={t("persongroups.new")}
        submitLabel={t("persongroups.add")}
        submitIcon={<IconPlus size={ICON_SIZE.inline} />}
        pending={createGroup.isPending}
        onSubmit={createAndAdd}
        autoFocus={groups.length === 0}
      />
      <Text size="xs" c="dimmed">
        {t("persongroups.savedastyoutick")}
      </Text>
      <Group justify="flex-end">
        <Button onClick={onClose}>{t("persongroups.done")}</Button>
      </Group>
    </Stack>
  );
}

/** Which of the user's groups one person is in (#1126): a checklist saved on every tick. */
export function PersonGroupsModal({ opened, onClose, person }: Props) {
  const { t } = useTranslation();
  return (
    <Modal
      size={DIALOG_SIZE.md}
      opened={opened}
      onClose={onClose}
      title={t("persongroups.dialogtitle", { name: person.name })}
    >
      <Checklist person={person} onClose={onClose} />
    </Modal>
  );
}
