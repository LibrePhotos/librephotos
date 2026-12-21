import { TextInput, Tooltip, UnstyledButton } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { IconPencil } from "@tabler/icons-react";
import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { newName } from "../../util/formSchemas";
import classes from "./EditableTitle.module.css";

type TitleRename = (name: string, done: () => void, refused: (message: string) => void) => void;

type FieldProps = Readonly<{
  title: string;
  label: string;
  existing: readonly string[];
  taken: (name: string) => string;
  pending: boolean;
  onRename: TitleRename;
  onDone: (byKey: boolean) => void;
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

  const byKey = useRef(false);
  const finish = () => onDone(byKey.current);
  const save = form.onSubmit(({ name }) => {
    if (pending) return;
    if (name === title) {
      finish();
      return;
    }
    onRename(name, finish, message => form.setFieldError("name", message));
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
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault();
        byKey.current = true;
        if (event.key === "Enter") save();
        else onDone(true);
      }}
      onBlur={() => {
        if (pending) return;
        byKey.current = false;
        if (form.isValid()) save();
        else onDone(false);
      }}
      disabled={pending}
    />
  );
}

export function useTitleFocusReturn(setEditing: (editing: boolean) => void) {
  const button = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    button.current?.focus();
  });
  const done = (byKey: boolean) => {
    refocus.current = byKey;
    setEditing(false);
  };
  return { button, done };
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
