import { Button, Group, Modal, Select, Stack, Text } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import React from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { SHEET_QUERY } from "../../theme/menuTheme";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { renderTagOption } from "./TagOption";
import { pickerTags, tagPickerFilter } from "./tagPicker";
import { subtreeIds, type TagNode } from "./tagTree";

const TOP_LEVEL = "top";

const targetSchema = z.object({ target: z.string().min(1) });

type Props = Readonly<{
  opened: boolean;
  onClose: () => void;
  mode: "move" | "merge";
  tag: TagNode | null;
  tags: readonly TagNode[];
  onSubmit: (target: TagNode | null) => void;
}>;

function targetsOf(mode: Props["mode"], tag: TagNode, tags: readonly TagNode[]): readonly TagNode[] {
  if (mode === "merge") return tags.filter(other => other.id !== tag.id);
  const inside = subtreeIds(tags, tag.id);
  return tags.filter(other => !inside.has(other.id) && other.id !== tag.parent);
}

function TargetForm({ mode, tag, tags, onClose, onSubmit }: Omit<Props, "opened"> & Readonly<{ tag: TagNode }>) {
  const { t } = useTranslation();
  const isPhone = useMediaQuery(SHEET_QUERY) === true;
  const form = useForm<{ target: string | null }>({
    initialValues: { target: null },
    validate: schemaResolver(targetSchema, { sync: true }),
  });
  const targets = targetsOf(mode, tag, tags);
  const allowed = new Set(targets.map(target => target.id));
  const entries = pickerTags(tags, "id").filter(entry => allowed.has(entry.tag.id));
  const data = [
    ...(mode === "move" && tag.parent !== null ? [{ value: TOP_LEVEL, label: t("tagalbum.toplevel") }] : []),
    ...entries.map(({ value, label }) => ({ value, label })),
  ];
  const submit = form.onSubmit(({ target }) => {
    onSubmit(target === TOP_LEVEL ? null : (targets.find(other => String(other.id) === target) ?? null));
    onClose();
  });
  const label = t(mode === "move" ? "tagalbum.moveto" : "tagalbum.mergeinto");
  return (
    <form onSubmit={submit}>
      <Stack>
        {mode === "merge" && <Text size="sm">{t("tagalbum.mergeintoexplanation", { name: tag.name })}</Text>}
        <Select
          data-autofocus={isPhone ? undefined : true}
          searchable
          aria-label={label}
          placeholder={label}
          data={data}
          {...form.getInputProps("target")}
          filter={tagPickerFilter(entries)}
          renderOption={renderTagOption(entries)}
          comboboxProps={{ withinPortal: true }}
        />
        <Group justify="flex-end">
          <Button variant="light" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={!form.isValid()}>
            {t(mode === "move" ? "tagalbum.move" : "tagalbum.merge")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function TagTargetModal({ opened, onClose, mode, tag, tags, onSubmit }: Props) {
  const { t } = useTranslation();
  const name = tag?.name ?? "";
  return (
    <Modal
      size={DIALOG_SIZE.sm}
      opened={opened}
      onClose={onClose}
      title={t(mode === "move" ? "tagalbum.movetag" : "tagalbum.mergeintotitle", { name })}
    >
      {tag && <TargetForm key={tag.id} mode={mode} tag={tag} tags={tags} onClose={onClose} onSubmit={onSubmit} />}
    </Modal>
  );
}
