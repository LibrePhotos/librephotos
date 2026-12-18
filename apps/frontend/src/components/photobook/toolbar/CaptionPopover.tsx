import type { PhotoBookPhotoItem } from "@librephotos/api-client";
import { Divider, Popover, Stack, Switch, Text, TextInput } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconAlignLeft, IconCalendar, IconMapPin, type Icon } from "@tabler/icons-react";
import type { ParseKeys } from "i18next";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useBook } from "../editor/EditorContext";
import { captionFor, type CaptionPart } from "../text/caption";
import { sharedMeasure } from "../text/draw";
import { CAPTION_PARTS, findCaption, setFrameCaption, setFrameCaptionText } from "./frameCaption";
import { keepEscape } from "./keepEscape";
import classes from "./Toolbar.module.css";

const PART_LOOK: Readonly<Record<CaptionPart, { icon: Icon; label: ParseKeys }>> = {
  date: { icon: IconCalendar, label: "photoBookEditor.toolbar.date" },
  place: { icon: IconMapPin, label: "photoBookEditor.toolbar.place" },
  caption: { icon: IconAlignLeft, label: "photoBookEditor.toolbar.description" },
};

const NOTHING = { taken_at: null, place: null, caption: null };

function CaptionSwitches({ item }: Readonly<{ item: PhotoBookPhotoItem }>) {
  const { t } = useTranslation();
  const editor = useBook();
  const photo = (item.photo_id === null ? undefined : editor.photos[item.photo_id]) ?? NOTHING;
  const current = findCaption(editor.document, item.id, photo)?.parts ?? [];
  const toggle = (part: CaptionPart, on: boolean) => {
    const parts = on ? [...current, part] : current.filter(other => other !== part);
    editor.commands.change(document => setFrameCaption(document, item.id, photo, parts, sharedMeasure()));
  };
  return (
    <Stack gap="sm" className={classes.captions}>
      {CAPTION_PARTS.map(part => {
        const look = PART_LOOK[part];
        const value = captionFor(photo, [part]);
        const PartIcon = look.icon;
        return (
          <div key={part} className={classes.captionRow}>
            <PartIcon size={18} className={classes.captionIcon} />
            <div className={classes.grow}>
              <Text size="sm" fw={600}>
                {t(look.label)}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                {value === "" ? t("photoBookEditor.toolbar.noValue") : value}
              </Text>
            </div>
            <Switch
              aria-label={t(look.label)}
              checked={current.includes(part)}
              disabled={value === ""}
              onChange={event => toggle(part, event.currentTarget.checked)}
            />
          </div>
        );
      })}
    </Stack>
  );
}

const CAPTION_MAX = 300;

function TypedCaption({ item }: Readonly<{ item: PhotoBookPhotoItem }>) {
  const { t } = useTranslation();
  const editor = useBook();
  const photo = (item.photo_id === null ? undefined : editor.photos[item.photo_id]) ?? NOTHING;
  const current = findCaption(editor.document, item.id, photo)?.item.text ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== current) {
      editor.commands.change(document => setFrameCaptionText(document, item.id, photo, draft, sharedMeasure()));
    }
    setDraft(null);
  };
  return (
    <TextInput
      size="sm"
      label={t("photoBookEditor.toolbar.ownCaption")}
      placeholder={t("photoBookEditor.toolbar.typeCaption")}
      maxLength={CAPTION_MAX}
      value={draft ?? current}
      onChange={event => setDraft(event.currentTarget.value)}
      onBlur={commit}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Enter") commit();
        if (event.key === "Escape") setDraft(null);
      }}
    />
  );
}

export function CaptionPopover({
  item,
  children,
}: Readonly<{ item: PhotoBookPhotoItem; children: (toggle: () => void) => ReactNode }>) {
  const [opened, { toggle, close }] = useDisclosure(false);
  return (
    <Popover
      trapFocus
      opened={opened}
      onChange={open => (open ? undefined : close())}
      position="bottom-start"
      width={280}
    >
      <Popover.Target>
        <span className={classes.target}>{children(toggle)}</span>
      </Popover.Target>
      <Popover.Dropdown onKeyDown={keepEscape}>
        <CaptionSwitches item={item} />
        <Divider my="sm" />
        <TypedCaption item={item} />
      </Popover.Dropdown>
    </Popover>
  );
}
