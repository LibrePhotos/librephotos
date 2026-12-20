import type { PersonGroup } from "@librephotos/api-client";
import { Avatar, Button, Group, MultiSelect, Stack, Text, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import React from "react";
import { useTranslation } from "react-i18next";
import { useCreatePersonGroupMutation, type Person } from "../../api_client/albums/hooks";
import { ApiError } from "../../api_client/apiError";
import { useFocusOnMount } from "../facedashboard/hooks/useFocusOnMount";
import { faceImageUrl } from "../facedashboard/personCover";
import { makeNewGroupSchema } from "./NewGroupForm.schema";

const SHOWN_PEOPLE = 50;
const nothingMore = () => {};

type Props = Readonly<{
  people: readonly Person[];
  existingNames: readonly string[];
  onCreated: (group: PersonGroup) => void;
  onBack: () => void;
}>;

export function NewGroupForm({ people, existingNames, onCreated, onBack }: Props) {
  const { t } = useTranslation();
  const create = useCreatePersonGroupMutation({ reportsErrors: true, announced: false });
  const nameInput = useFocusOnMount<HTMLInputElement>(true, nothingMore);
  const initialValues: { name: string; personIds: string[] } = { name: "", personIds: [] };
  const form = useForm({
    initialValues,
    validate: schemaResolver(makeNewGroupSchema(t, existingNames), { sync: true }),
  });
  const faceOf = new Map(people.map(person => [person.id, person.face_url]));
  const submit = form.onSubmit(({ name, personIds }) => {
    void create
      .mutateAsync({ name: name.trim(), personIds: personIds.map(Number) })
      .then(onCreated, (error: unknown) => {
        form.setFieldError("name", (error instanceof ApiError && error.serverMessage) || t("toasts.requestfailed"));
      });
  });

  return (
    <form onSubmit={submit}>
      <Stack>
        <TextInput ref={nameInput} label={t("nameSharing.groupName")} {...form.getInputProps("name")} />
        <MultiSelect
          label={t("people")}
          placeholder={form.values.personIds.length === 0 ? t("nameSharing.searchPeople") : undefined}
          data={people.map(person => ({ value: person.id, label: person.name }))}
          renderOption={({ option }) => (
            <Group gap="xs" wrap="nowrap">
              <Avatar src={faceImageUrl(faceOf.get(option.value) ?? "")} alt="" radius="xl" size={32} />
              <Text size="sm" truncate>
                {option.label}
              </Text>
            </Group>
          )}
          searchable
          comboboxProps={{ floatingStrategy: "fixed" }}
          hidePickedOptions
          limit={SHOWN_PEOPLE}
          nothingFoundMessage={t("personalbum.mergepickernothingfound")}
          {...form.getInputProps("personIds")}
        />
        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={onBack}>
            {t("back")}
          </Button>
          <Button type="submit" loading={create.isPending}>
            {t("nameSharing.createGroup")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
