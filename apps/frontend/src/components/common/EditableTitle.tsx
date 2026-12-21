import { TextInput, Tooltip, UnstyledButton } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { IconPencil } from "@tabler/icons-react";
import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { newName } from "../../util/formSchemas";
import classes from "./EditableTitle.module.css";

type TitleRename = (name: string, done: () => void, refused: (message?: string) => void) => void;

type FieldProps = Readonly<{
  title: string;
  label: string;
  existing: readonly string[];
  taken: (name: string) => string;
  pending: boolean;
  onRename: TitleRename;
  onDone: () => void;
}>;

export function TitleNameField({ title, label, existing, taken, pending, onRename, onDone }: FieldProps) {
  const { t } = useTranslation();
  const form = useForm({
    initialValues: { name: title },
    validate: schemaResolver(z.object({ name: newName(existing, { blank: t("errornameblank"), taken }) }), {
      sync: true,
    }),
    validateInputOnChange: ["name"],
    transformValues: values => ({ name: values.name.trim() }),
  });

  const sent = useRef(false);
  const save = form.onSubmit(({ name }) => {
    if (sent.current) return;
    if (name === title) {
      onDone();
      return;
    }
    sent.current = true;
    onRename(name, onDone, message => {
      sent.current = false;
      if (message) form.setFieldError("name", message);
    });
  });

  return (
    <TextInput
      variant="unstyled"
      autoFocus
      aria-label={label}
      classNames={{ input: classes.input, error: classes.error }}
      {...form.getInputProps("name")}
      onFocus={event => event.currentTarget.select()}
      onKeyDown={event => {
        if (event.key === "Enter") save();
        if (event.key === "Escape") onDone();
      }}
      onBlur={() => (form.isValid() ? save() : onDone())}
      disabled={pending}
    />
  );
}

export function useTitleFocusReturn(editing: boolean) {
  const button = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(editing);
  useEffect(() => {
    if (wasEditing.current && !editing) button.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  return button;
}

type ButtonProps = Readonly<{ title: string; onEdit: () => void; ref?: React.Ref<HTMLButtonElement> }>;

export function TitleRenameButton({ title, onEdit, ref }: ButtonProps) {
  const { t } = useTranslation();
  return (
    <Tooltip label={t("useralbum.clicktorename")} position="bottom-start" openDelay={400}>
      <UnstyledButton ref={ref} className={classes.button} onClick={onEdit}>
        {title}
        <IconPencil size={18} className={classes.pencil} aria-hidden />
      </UnstyledButton>
    </Tooltip>
  );
}
