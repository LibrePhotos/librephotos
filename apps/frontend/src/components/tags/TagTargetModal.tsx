import { Button, Group, Modal, Select, Stack, Text } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import React from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { renderTagOption } from "./TagOption";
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
  return tags.filter(other => !inside.has(other.id));
}

function TargetForm({ mode, tag, tags, onClose, onSubmit }: Omit<Props, "opened"> & Readonly<{ tag: TagNode }>) {
  const { t } = useTranslation();
  const current = mode === "move" ? String(tag.parent ?? TOP_LEVEL) : null;
  const form = useForm<{ target: string | null }>({
    initialValues: { target: null },
    validate: schemaResolver(targetSchema, { sync: true }),
  });
  const choice = form.values.target;
  const targets = targetsOf(mode, tag, tags);
  const data = [
    ...(mode === "move" ? [{ value: TOP_LEVEL, label: t("tagalbum.toplevel") }] : []),
    ...targets.map(target => ({ value: String(target.id), label: target.name })),
  ];
  const submit = form.onSubmit(({ target }) => {
    onSubmit(target === TOP_LEVEL ? null : (targets.find(other => String(other.id) === target) ?? null));
    onClose();
  });
  return (
    <Stack>
      {mode === "merge" && <Text size="sm">{t("tagalbum.mergeintoexplanation", { name: tag.name })}</Text>}
      <Select
        data-autofocus
        searchable
        aria-label={t("tagalbum.tagplaceholder")}
        placeholder={t("tagalbum.tagplaceholder")}
        data={data}
        {...form.getInputProps("target")}
        renderOption={renderTagOption(tags, "id")}
        comboboxProps={{ withinPortal: true }}
      />
      <Group justify="flex-end">
        <Button variant="light" onClick={onClose}>
          {t("cancel")}
        </Button>
        <Button disabled={!form.isValid() || choice === current} onClick={() => submit()}>
          {t(mode === "move" ? "tagalbum.move" : "tagalbum.merge")}
        </Button>
      </Group>
    </Stack>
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
