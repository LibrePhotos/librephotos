import { Button, Group, Modal, Stack, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import React, { useEffect, useEffectEvent } from "react";
import { useTranslation } from "react-i18next";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { makeTagRenameSchema } from "./TagRenameModal.schema";

type Props = Readonly<{
  opened: boolean;
  onClose: () => void;
  /** The tag being renamed; its name labels the input. */
  tagName: string | undefined;
  /** Every tag name, for the duplicate check. */
  existingNames: readonly string[];
  onSubmit: (newName: string) => void;
}>;

export function TagRenameModal({ opened, onClose, tagName, existingNames, onSubmit }: Props) {
  const { t } = useTranslation();
  const form = useForm({
    initialValues: { name: "" },
    validate: schemaResolver(
      makeTagRenameSchema(
        t,
        existingNames.filter(name => name !== tagName)
      ),
      { sync: true }
    ),
    validateInputOnChange: ["name"],
    transformValues: ({ name }) => ({ name: name.trim() }),
  });
  // Every opening starts with an empty name. `form` is a new object every render, not a trigger.
  const startOver = useEffectEvent(() => {
    form.setInitialValues({ name: tagName ?? "" });
    form.setValues({ name: tagName ?? "" });
  });
  useEffect(() => {
    if (opened) startOver();
  }, [opened]);
  const rename = form.onSubmit(({ name }) => {
    if (name !== tagName) onSubmit(name);
    onClose();
  });

  return (
    <Modal
      size={DIALOG_SIZE.sm}
      opened={opened}
      onClose={onClose}
      title={t("tagalbum.renamenamed", { name: tagName ?? "" })}
    >
      <form onSubmit={rename}>
        <Stack>
          <TextInput
            data-autofocus
            aria-label={t("tagalbum.renametag")}
            placeholder={t("tagalbum.tagplaceholder")}
            {...form.getInputProps("name")}
          />
          <Group justify="flex-end">
            <Button variant="light" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={!form.isValid()}>
              {t("rename")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
