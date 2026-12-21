import { Button, Group, Modal, Pill, Stack, Text } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { SHEET_QUERY } from "../../theme/menuTheme";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { TagPicker } from "./TagPicker";
import { pickerTags, type PickerTag } from "./tagPickerRules";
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

function useTargetEntries(mode: Props["mode"], tag: TagNode, tags: readonly TagNode[]): PickerTag[] {
  const { t } = useTranslation();
  const allowed = new Set(targetsOf(mode, tag, tags).map(target => target.id));
  const entries = pickerTags(tags, "id").filter(entry => allowed.has(entry.tag.id));
  if (mode === "merge" || tag.parent === null) return entries;
  const name = t("tagalbum.toplevel");
  return [{ value: TOP_LEVEL, tag: { id: -1, name, parent: null }, path: [name], label: name }, ...entries];
}

function TargetForm({ mode, tag, tags, onClose, onSubmit }: Omit<Props, "opened"> & Readonly<{ tag: TagNode }>) {
  const { t } = useTranslation();
  const isPhone = useMediaQuery(SHEET_QUERY) === true;
  const [typed, setTyped] = useState("");
  const form = useForm<{ target: string | null }>({
    initialValues: { target: null },
    validate: schemaResolver(targetSchema, { sync: true }),
  });
  const entries = useTargetEntries(mode, tag, tags);
  const chosen = entries.find(entry => entry.value === form.values.target);
  const submit = form.onSubmit(({ target }) => {
    onSubmit(target === TOP_LEVEL ? null : (tags.find(other => String(other.id) === target) ?? null));
    onClose();
  });
  const label = t(mode === "move" ? "tagalbum.moveto" : "tagalbum.mergeinto");
  return (
    <form onSubmit={submit}>
      <Stack>
        {mode === "merge" && <Text size="sm">{t("tagalbum.mergeintoexplanation", { name: tag.name })}</Text>}
        <TagPicker
          data-autofocus={isPhone ? undefined : true}
          aria-label={label}
          placeholder={chosen ? undefined : label}
          entries={entries}
          taken={chosen ? [chosen.tag.name] : []}
          creates={false}
          inline
          typed={typed}
          onTypedChange={setTyped}
          onPick={pick => {
            if (pick.kind === "tag") form.setFieldValue("target", pick.entry.value);
          }}
          onBackspaceEmpty={() => form.setFieldValue("target", null)}
          onSubmitEmpty={() => submit()}
          pills={
            chosen && (
              <Pill
                withRemoveButton
                onRemove={() => form.setFieldValue("target", null)}
                removeButtonProps={{ tabIndex: 0, "aria-hidden": undefined, "aria-label": t("tagalbum.cleartarget") }}
              >
                {chosen.label}
              </Pill>
            )
          }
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
