import type { ListUser, NameShare, NameShareChoice } from "@librephotos/api-client";
import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import React from "react";
import { useTranslation } from "react-i18next";
import { useFetchPersonGroupsQuery } from "../../api_client/albums/hooks";
import {
  useCreateNameShareMutation,
  useDeleteNameShareMutation,
  useUpdateNameShareMutation,
} from "../../api_client/nameShares/hooks";
import { firstName, personName } from "../libraryShare/libraryShareFields";
import { choiceOf, makeShareNamesSchema, valuesOf } from "./nameChoice";
import { UserSelect } from "./UserSelect";
import { WhoseNames } from "./WhoseNames";

type FormProps = Readonly<{
  users: readonly ListUser[];
  share?: NameShare;
  saving: boolean;
  onSave: (recipientId: number, choice: NameShareChoice) => void;
  onStop?: () => void;
  stopping?: boolean;
}>;

function ShareNamesForm({ users, share, saving, onSave, onStop, stopping = false }: FormProps) {
  const { t } = useTranslation();
  const { data: groups } = useFetchPersonGroupsQuery();
  const onlyUser = users.length === 1 ? users[0] : undefined;
  const recipientId = share?.recipient.id ?? onlyUser?.id;
  const form = useForm({
    initialValues: valuesOf(share, recipientId === undefined ? "" : String(recipientId)),
    validate: schemaResolver(makeShareNamesSchema(t), { sync: true }),
  });
  const recipient = users.find(user => String(user.id) === form.values.recipientId);
  const submit = form.onSubmit(values => {
    const choice = choiceOf(groups?.length === 0 ? { ...values, whose: "everyone" } : values);
    onSave(Number(values.recipientId), choice);
  });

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
        <WhoseNames form={form} groups={groups ?? share?.groups ?? undefined} />
        <Group justify="space-between" mt="xs">
          {share ? (
            <Button variant="subtle" color="red" onClick={onStop} loading={stopping}>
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

export function ShareNamesModal({ opened, onClose, users }: Props & Readonly<{ users: readonly ListUser[] }>) {
  const { t } = useTranslation();
  const fullScreen = useMediaQuery("(max-width: 576px)");
  const create = useCreateNameShareMutation();
  const save = (recipientId: number, choice: NameShareChoice) => {
    const recipient = users.find(user => user.id === recipientId);
    const recipientName = recipient ? firstName(recipient) : "";
    create.mutate({ recipientId, recipientName, choice }, { onSuccess: onClose });
  };
  return (
    <Modal opened={opened} onClose={onClose} title={t("nameSharing.share")} fullScreen={fullScreen}>
      <ShareNamesForm users={users} saving={create.isPending} onSave={save} />
    </Modal>
  );
}

export function ChangeNamesModal({ opened, onClose, share }: Props & Readonly<{ share: NameShare }>) {
  const { t } = useTranslation();
  const fullScreen = useMediaQuery("(max-width: 576px)");
  const update = useUpdateNameShareMutation();
  const remove = useDeleteNameShareMutation();
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("nameSharing.namesFor", { name: personName(share.recipient) })}
      fullScreen={fullScreen}
    >
      <ShareNamesForm
        users={[]}
        share={share}
        saving={update.isPending}
        onSave={(_, choice) => update.mutate({ shareId: share.id, choice }, { onSuccess: onClose })}
        stopping={remove.isPending}
        onStop={() =>
          remove.mutate({ shareId: share.id, side: "owner", name: firstName(share.recipient) }, { onSuccess: onClose })
        }
      />
    </Modal>
  );
}
