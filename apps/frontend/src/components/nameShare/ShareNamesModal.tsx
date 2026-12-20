import type { ListUser, NameShare, NameShareChoice } from "@librephotos/api-client";
import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { useDisclosure, useMediaQuery } from "@mantine/hooks";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { shownPeople, useFetchPeopleAlbumsQuery, useFetchPersonGroupsQuery } from "../../api_client/albums/hooks";
import {
  useCreateNameShareMutation,
  useDeleteNameShareMutation,
  useUpdateNameShareMutation,
} from "../../api_client/nameShares/hooks";
import { firstName, personName } from "../libraryShare/libraryShareFields";
import { ConfirmModal } from "../modals/ConfirmModal";
import { choiceOf, makeShareNamesSchema, valuesOf } from "./nameChoice";
import { NewGroupForm } from "./NewGroupForm";
import classes from "./ShareNames.module.css";
import { UserSelect } from "./UserSelect";
import { WhoseNames } from "./WhoseNames";

type FormProps = Readonly<{
  users: readonly ListUser[];
  share?: NameShare;
  saving: boolean;
  onSave: (recipientId: number, choice: NameShareChoice) => void;
  onStop?: () => void;
  newGroup: NewGroupStep;
}>;

type NewGroupStep = Readonly<{ opened: boolean; open: () => void; close: () => void }>;

function NobodyNamed() {
  const { t } = useTranslation();
  return (
    <Stack align="flex-start">
      <Text size="sm">{t("emptystate.facesTab.labeled.title")}</Text>
      <Button renderRoot={props => <Link {...props} to="/faces" />}>{t("personalbum.namepeople")}</Button>
    </Stack>
  );
}

function ShareNamesForm({ users, share, saving, onSave, onStop, newGroup }: FormProps) {
  const { t } = useTranslation();
  const { data: groups } = useFetchPersonGroupsQuery();
  const { data: people } = useFetchPeopleAlbumsQuery();
  const named = people && shownPeople(people).filter(person => person.face_count > 0);
  const [backFromNewGroup, focusNewGroup] = useDisclosure(false);
  const onlyUser = users.length === 1 ? users[0] : undefined;
  const recipientId = share?.recipient.id ?? onlyUser?.id;
  const form = useForm({
    initialValues: valuesOf(share, recipientId === undefined ? "" : String(recipientId)),
    validate: schemaResolver(makeShareNamesSchema(t), { sync: true }),
  });
  const recipient = users.find(user => String(user.id) === form.values.recipientId);
  const submit = form.onSubmit(values => onSave(Number(values.recipientId), choiceOf(values)));
  const leaveNewGroup = () => {
    focusNewGroup.open();
    newGroup.close();
  };

  if (!share && named?.length === 0) return <NobodyNamed />;
  if (newGroup.opened) {
    return (
      <NewGroupForm
        people={named ?? []}
        existingNames={(groups ?? []).map(group => group.name)}
        onBack={leaveNewGroup}
        onCreated={group => {
          form.setFieldValue("groupIds", [...form.values.groupIds, String(group.id)]);
          leaveNewGroup();
        }}
      />
    );
  }

  return (
    <form onSubmit={submit}>
      <Stack>
        {!share && (
          <UserSelect
            users={users}
            value={form.values.recipientId}
            error={form.errors.recipientId}
            onChange={id => form.setFieldValue("recipientId", id)}
          />
        )}
        <WhoseNames
          form={form}
          groups={groups ?? share?.groups ?? []}
          onNewGroup={newGroup.open}
          backFromNewGroup={backFromNewGroup}
          onFocused={focusNewGroup.close}
        />
        <Group justify="space-between" mt="xs">
          {share ? (
            <Button variant="subtle" color="red" className={classes.stop} onClick={onStop}>
              {t("librarySharing.stopSharing")}
            </Button>
          ) : (
            <Text size="sm" c="dimmed">
              {t("nameSharing.onlyNames")}
            </Text>
          )}
          <Button type="submit" loading={saving} maw="100%">
            {share && t("save")}
            {!share &&
              (recipient ? t("librarySharing.shareWith", { name: firstName(recipient) }) : t("librarySharing.share"))}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

type Props = Readonly<{ opened: boolean; onClose: () => void }>;

function useNewGroupStep(): NewGroupStep {
  const [opened, { open, close }] = useDisclosure(false);
  return { opened, open, close };
}

export function ShareNamesModal({ opened, onClose, users }: Props & Readonly<{ users: readonly ListUser[] }>) {
  const { t } = useTranslation();
  const fullScreen = useMediaQuery("(max-width: 576px)");
  const newGroup = useNewGroupStep();
  const create = useCreateNameShareMutation();
  const save = (recipientId: number, choice: NameShareChoice) => {
    const recipient = users.find(user => user.id === recipientId);
    const recipientName = recipient ? firstName(recipient) : "";
    create.mutate({ recipientId, recipientName, choice }, { onSuccess: onClose });
  };
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      onExitTransitionEnd={newGroup.close}
      title={t(newGroup.opened ? "persongroups.new" : "nameSharing.share")}
      fullScreen={fullScreen}
    >
      <ShareNamesForm users={users} saving={create.isPending} onSave={save} newGroup={newGroup} />
    </Modal>
  );
}

export function ChangeNamesModal({ opened, onClose, share }: Props & Readonly<{ share: NameShare }>) {
  const { t } = useTranslation();
  const fullScreen = useMediaQuery("(max-width: 576px)");
  const newGroup = useNewGroupStep();
  const [stopOpened, stopDialog] = useDisclosure(false);
  const update = useUpdateNameShareMutation();
  const remove = useDeleteNameShareMutation();
  const name = firstName(share.recipient);
  const stop = () =>
    remove.mutate(
      { shareId: share.id, side: "owner", name },
      {
        onSuccess: () => {
          stopDialog.close();
          onClose();
        },
      }
    );
  return (
    <>
      <Modal
        opened={opened}
        onClose={onClose}
        onExitTransitionEnd={newGroup.close}
        title={
          newGroup.opened ? t("persongroups.new") : t("nameSharing.namesFor", { name: personName(share.recipient) })
        }
        fullScreen={fullScreen}
        closeOnEscape={!stopOpened}
      >
        <ShareNamesForm
          users={[]}
          share={share}
          saving={update.isPending}
          onSave={(_, choice) => update.mutate({ shareId: share.id, choice }, { onSuccess: onClose })}
          onStop={stopDialog.open}
          newGroup={newGroup}
        />
      </Modal>
      <ConfirmModal
        opened={stopOpened}
        onClose={stopDialog.close}
        onConfirm={stop}
        loading={remove.isPending}
        title={t("librarySharing.stopSharingTitle", { name })}
        message={t("nameSharing.stopSharingMessage", { name })}
        confirmLabel={t("librarySharing.stopSharing")}
      />
    </>
  );
}
