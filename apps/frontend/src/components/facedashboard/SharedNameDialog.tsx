import type { NamedPerson } from "@librephotos/api-client";
import { Avatar, Button, Group, Modal, Stack, Text, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import React from "react";
import { useTranslation } from "react-i18next";
import { useFetchPeopleAlbumsQuery } from "../../api_client/albums/hooks";
import { findByName } from "../../util/formSchemas";
import { makePersonNameSchema } from "../album/personName.schema";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { modalTitleStyles } from "../modals/modalTitleStyles";
import { useFocusOnMount } from "./hooks/useFocusOnMount";
import { usePeopleCovers } from "./hooks/usePeopleCovers";
import type { SharedNameDialog as DialogState } from "./hooks/useSharedNames";
import { coverFaceUrl, faceImageUrl } from "./personCover";
import classes from "./SharedNameDialog.module.css";
import type { SharedNameQuestion } from "./sharedNameQuestions";

type Props = Readonly<{ dialog: DialogState }>;

const FACE_SIZE = 96;
const nothingMore = () => {};

function Face({ src, label }: Readonly<{ src: string | undefined; label: string }>) {
  return (
    <Stack gap={4} align="center" className={classes.face}>
      <Avatar src={src} alt="" radius="md" size={FACE_SIZE} />
      <Text size="xs" c="dimmed" ta="center" lineClamp={2}>
        {label}
      </Text>
    </Stack>
  );
}

function SamePersonQuestion({
  question,
  existing,
  dialog,
}: Readonly<{ question: SharedNameQuestion; existing: NamedPerson; dialog: DialogState }>) {
  const { t } = useTranslation();
  const own = usePeopleCovers().get(existing.id);
  const samePerson = useFocusOnMount<HTMLButtonElement>(true, nothingMore);
  return (
    <Stack>
      <Group justify="center" align="flex-start" gap="md" wrap="nowrap">
        <Face src={own && faceImageUrl(own)} label={t("facesdashboard.sharedname.yours")} />
        <Face src={coverFaceUrl(question.group, undefined)} label={t("facesdashboard.sharedname.suggested")} />
      </Group>
      <Group grow gap="xs">
        <Button variant="default" onClick={() => dialog.setExisting(null)}>
          {t("facesdashboard.sharedname.someoneelse")}
        </Button>
        <Button ref={samePerson} data-autofocus onClick={() => dialog.samePerson(existing)}>
          {t("facesdashboard.sharedname.sameperson")}
        </Button>
      </Group>
    </Stack>
  );
}

function NameForm({ question, dialog }: Readonly<{ question: SharedNameQuestion; dialog: DialogState }>) {
  const { t } = useTranslation();
  const { data: everyone = [] } = useFetchPeopleAlbumsQuery();
  const people = everyone.filter(person => person.face_count > 0);
  const nameInput = useFocusOnMount<HTMLInputElement>(true, nothingMore);
  const form = useForm({
    initialValues: { name: findByName(people, question.group.name) ? "" : question.group.name },
    validate: schemaResolver(makePersonNameSchema(t, []), { sync: true }),
    transformValues: ({ name }) => ({ name: name.trim() }),
  });
  const submit = ({ name }: { name: string }) => {
    const taken = findByName(people, name);
    if (taken) dialog.setExisting({ id: Number(taken.id), name: taken.name });
    else dialog.nameAs(name);
  };
  return (
    <form onSubmit={form.onSubmit(submit)}>
      <Stack>
        <TextInput
          ref={nameInput}
          data-autofocus
          label={t("personalbum.nameplaceholder")}
          {...form.getInputProps("name")}
        />
        <Group justify="flex-end">
          <Button variant="light" onClick={dialog.cancel}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={!form.isValid()}>
            {t("facesdashboard.sharedname.namefaces", { count: question.faceIds.length })}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function SharedNameDialog({ dialog }: Props) {
  const { t } = useTranslation();
  const { question, opened } = dialog;
  const existing = question?.existing;
  return (
    <Modal
      size={DIALOG_SIZE.sm}
      styles={modalTitleStyles}
      zIndex={1500}
      opened={opened}
      onClose={dialog.cancel}
      title={
        existing
          ? t("facesdashboard.sharedname.alreadyhave", { name: existing.name })
          : t("facesdashboard.sharedname.whoisthis")
      }
    >
      {question &&
        (existing ? (
          <SamePersonQuestion
            key={`${question.group.id}-${existing.id}`}
            question={question}
            existing={existing}
            dialog={dialog}
          />
        ) : (
          <NameForm key={question.group.id} question={question} dialog={dialog} />
        ))}
    </Modal>
  );
}
