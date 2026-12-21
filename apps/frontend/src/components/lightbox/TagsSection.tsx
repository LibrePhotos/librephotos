import type { Photo as PhotoType } from "@librephotos/api-client";
import { Loader, Pill, Stack, TagsInput, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { useFocusWithin } from "@mantine/hooks";
import { IconFileImport } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetchPhotoMetadataQuery } from "../../api_client/photos/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { TAG_SUGGESTION_LIMIT, tagOptionsFilter } from "../../util/tagOptionsFilter";
import { writeDestination, writeModeOf } from "../settings/metadataWrite";
import { renderTagOption } from "../tags/TagOption";
import { SectionTitle } from "./SectionTitle";
import classes from "./TagsSection.module.css";
import { useLiveTags, type ShownTag } from "./useLiveTags";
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

const NO_NAMES: string[] = [];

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

type PillProps = Readonly<{ shown: ShownTag; fromFile: boolean; onRemove: () => void }>;

function TagPill({ shown, fromFile, onRemove }: PillProps) {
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
      removeButtonProps={{ tabIndex: 0, "aria-hidden": false, "aria-label": t("lightbox.sidebar.removeTag", { name }) }}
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
  const { ref, focused } = useFocusWithin<HTMLDivElement>();
  const [typed, setTyped] = useState("");
  const onPhoto = new Set(shown.map(entry => entry.name));
  const options = allTags.filter(tag => !onPhoto.has(tag.name)).map(tag => tag.name);

  return (
    <Stack gap="xs" ref={ref}>
      {heading ?? <SectionTitle>{t("lightbox.sidebar.tags")}</SectionTitle>}
      {shown.length > 0 && (
        <Pill.Group>
          {shown.map(entry => (
            <TagPill
              key={entry.name}
              shown={entry}
              fromFile={isFromFile(entry.name)}
              onRemove={() => entry.tag && remove(entry.tag)}
            />
          ))}
        </Pill.Group>
      )}
      <TagsInput
        autoFocus={autoFocus}
        aria-label={t("lightbox.sidebar.addTag")}
        placeholder={t("lightbox.sidebar.addTag")}
        value={NO_NAMES}
        onChange={names => names.forEach(add)}
        searchValue={typed}
        onSearchChange={setTyped}
        acceptValueOnBlur={false}
        splitChars={[","]}
        data={options}
        filter={tagOptionsFilter}
        limit={TAG_SUGGESTION_LIMIT}
        renderOption={renderTagOption(allTags, "name")}
        onKeyDown={event => {
          if (event.key === "Escape") setTyped("");
        }}
      />
      {focused && shown.some(entry => isFromFile(entry.name)) && <FromFileHint />}
      {focused && <WriteBackHint field="tags" />}
    </Stack>
  );
}
