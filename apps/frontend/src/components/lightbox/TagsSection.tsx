import type { Photo as PhotoType } from "@librephotos/api-client";
import { Loader, Pill, Stack, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { useFocusWithin } from "@mantine/hooks";
import { IconFileImport } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import React, { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetchPhotoMetadataQuery } from "../../api_client/photos/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { writeDestination, writeModeOf } from "../settings/metadataWrite";
import { TagPicker } from "../tags/TagPicker";
import { pickerTags } from "../tags/tagPickerRules";
import { SectionTitle } from "./SectionTitle";
import classes from "./TagsSection.module.css";
import { useLiveTags, type ShownTag } from "./useLiveTags";
import { useViewerScope } from "./ViewerDarkScope";
import { WriteBackHint } from "./WriteBackHint";

type TagsSectionProps = {
  photoDetail: PhotoType;
  heading?: React.ReactNode;
  autoFocus?: boolean;
};

/** How a name is compared with the file's keywords: a scan makes a tag of each keyword, trimmed. */
const keywordKey = (name: string) => name.trim().toLowerCase();

/**
 * Tells whether a tag name is among the photo's file keywords (XMP Subject,
 * IPTC Keywords). A scan turns every keyword into a tag, so such a tag came
 * from the file; one the user typed did not.
 */
function useIsFromFile(photoId: string): (name: string) => boolean {
  const { data: metadata } = useFetchPhotoMetadataQuery(photoId);
  const keys = new Set((metadata?.keywords ?? []).map(keywordKey));
  return name => keys.has(keywordKey(name));
}

function focusAfterRemoval(button: HTMLElement, fallback: HTMLInputElement | null) {
  const section = button.closest("[data-tags-section]");
  const buttons = Array.from(section?.querySelectorAll<HTMLElement>(`.${classes.remove}`) ?? []);
  const next = buttons.slice(buttons.indexOf(button) + 1)[0];
  if (next) next.focus();
  else fallback?.focus();
}

function forwardEscape(input: HTMLInputElement | null) {
  if (!input) return;
  const dialog = input.closest('[role="dialog"]');
  input.blur();
  dialog?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
}

export function TagsSection(props: TagsSectionProps) {
  return <TagsEditor key={props.photoDetail.image_hash} {...props} />;
}

/** The file marker. It names itself, so a screen reader hears where the tag came from. */
function FromFileIcon() {
  const { t } = useTranslation();
  return (
    <IconFileImport
      size={12}
      className={`${classes.fromFileIcon} ${classes.inText}`}
      role="img"
      aria-label={t("lightbox.sidebar.tagFromFile")}
    />
  );
}

/**
 * The editor's note on the marked tags. While tags stay in LibrePhotos, removing a file tag leaves
 * it in the file and a rescan adds it back; with "Write edits to files" on, the removal reaches the
 * file and sticks (#2289). Nothing until the user's settings are loaded, like WriteBackHint.
 */
function FromFileHint() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUserSelfDetailsQuery();
  if (!user) return null;
  const written = writeDestination("tags", writeModeOf(user.save_metadata_to_disk)) !== "none";
  return (
    <Text size="xs" c="dimmed">
      <IconFileImport size={12} className={`${classes.fromFileIcon} ${classes.inText}`} aria-hidden />
      {t(written ? "lightbox.sidebar.tagsFromFileHintWritten" : "lightbox.sidebar.tagsFromFileHint")}
    </Text>
  );
}

type PillProps = Readonly<{
  shown: ShownTag;
  fromFile: boolean;
  onRemove: () => void;
  onRemoved: (button: HTMLElement) => void;
}>;

function TagPill({ shown, fromFile, onRemove, onRemoved }: PillProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { tag, name, pending } = shown;
  const label = (
    <UnstyledButton
      className={classes.name}
      disabled={!tag}
      onClick={() => tag && void navigate({ to: "/album/tags/$id", params: { id: String(tag.id) } })}
    >
      {fromFile && <FromFileIcon />}
      {name}
    </UnstyledButton>
  );
  return (
    <Pill
      size="md"
      className={classes.pill}
      data-pending={pending || undefined}
      aria-busy={pending || undefined}
      withRemoveButton={!pending}
      onRemove={onRemove}
      removeButtonProps={{
        tabIndex: 0,
        "aria-hidden": undefined,
        "aria-label": t("lightbox.sidebar.removeTag", { name }),
        className: classes.remove,
        onClick: event => onRemoved(event.currentTarget),
      }}
    >
      {fromFile ? (
        <Tooltip
          label={t("lightbox.sidebar.tagFromFile")}
          openDelay={400}
          events={{ hover: true, focus: true, touch: false }}
        >
          {label}
        </Tooltip>
      ) : (
        label
      )}
      {pending && <Loader size={10} className={classes.pending} />}
    </Pill>
  );
}

function TagsEditor({ photoDetail, heading, autoFocus = false }: TagsSectionProps) {
  const { t } = useTranslation();
  const { shown, allTags, add, remove } = useLiveTags(photoDetail.id);
  const isFromFile = useIsFromFile(photoDetail.id);
  const scope = useViewerScope();
  const { ref, focused } = useFocusWithin<HTMLDivElement>();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const entries = useMemo(() => pickerTags(allTags, "name"), [allTags]);

  return (
    <Stack gap="xs" ref={ref} data-tags-section>
      {heading ?? <SectionTitle>{t("lightbox.sidebar.tags")}</SectionTitle>}
      {shown.length > 0 && (
        <Pill.Group>
          {shown.map(entry => (
            <TagPill
              key={entry.name}
              shown={entry}
              fromFile={isFromFile(entry.name)}
              onRemove={() => entry.tag && remove(entry.tag)}
              onRemoved={button => focusAfterRemoval(button, input.current)}
            />
          ))}
        </Pill.Group>
      )}
      <TagPicker
        ref={input}
        autoFocus={autoFocus}
        aria-label={t("lightbox.sidebar.addTag")}
        placeholder={t("lightbox.sidebar.addTag")}
        entries={entries}
        taken={shown.map(entry => entry.name)}
        creates
        typed={typed}
        onTypedChange={setTyped}
        onPick={pick => add(pick.kind === "create" ? pick.name : pick.entry.tag.name)}
        onEscape={() => forwardEscape(input.current)}
        portalTarget={scope}
      />
      {focused && shown.some(entry => isFromFile(entry.name)) && <FromFileHint />}
      {focused && <WriteBackHint field="tags" />}
    </Stack>
  );
}
