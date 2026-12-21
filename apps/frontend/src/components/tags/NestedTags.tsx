import type { TagListEntry } from "@librephotos/api-client";
import { Button, Text, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { useDisclosure } from "@mantine/hooks";
import { IconChevronRight, IconPlus, IconTag } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import React, { useRef } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { useCreateTagMutation, useFetchTagsQuery } from "../../api_client/tags/hooks";
import { newName } from "../../util/formSchemas";
import { MediaCard } from "../common/surfaces/MediaCard";
import { Tile } from "../Tile";
import classes from "./NestedTags.module.css";
import { tagMeta } from "./tagMeta";

const COVER_SIZE = 52;

function NestedTagCard({ tag }: Readonly<{ tag: TagListEntry }>) {
  const { t } = useTranslation();
  const cover = tag.cover_photos[0];
  return (
    <MediaCard
      padding={0}
      className={classes.card}
      renderRoot={props => <Link {...props} to="/album/tags/$id" params={{ id: String(tag.id) }} />}
    >
      <span className={classes.cover}>
        {cover ? (
          <Tile
            className={classes.coverImage}
            image_hash={cover.image_hash}
            video={cover.video === true}
            width={COVER_SIZE}
            height={COVER_SIZE}
          />
        ) : (
          <IconTag size={20} aria-hidden />
        )}
      </span>
      <span className={classes.text}>
        <Text fw={600} size="sm" lineClamp={2}>
          {tag.name}
        </Text>
        <Text size="xs" c="dimmed" lineClamp={2}>
          {tagMeta(t, tag)}
        </Text>
      </span>
      <IconChevronRight size={18} className={classes.chevron} aria-hidden />
    </MediaCard>
  );
}

type NewTagProps = Readonly<{ parentId: number | null; onDone: () => void }>;

function NewTagField({ parentId, onDone }: NewTagProps) {
  const { t } = useTranslation();
  const { data: tags } = useFetchTagsQuery();
  const create = useCreateTagMutation();
  const schema = z.object({
    name: newName(
      (tags ?? []).map(tag => tag.name),
      { blank: t("errornameblank"), taken: name => t("tagalbum.tagalreadyexists", { name }) }
    ),
  });
  const form = useForm({
    initialValues: { name: "" },
    validate: schemaResolver(schema, { sync: true }),
    validateInputOnChange: ["name"],
    transformValues: values => ({ name: values.name.trim() }),
  });
  const submit = form.onSubmit(({ name }) => create.mutate({ name, parent: parentId }, { onSuccess: onDone }));
  return (
    <TextInput
      autoFocus
      className={classes.field}
      aria-label={t("tagalbum.newtag")}
      placeholder={t("tagalbum.tagplaceholder")}
      {...form.getInputProps("name")}
      disabled={create.isPending}
      onKeyDown={event => {
        if (event.key === "Enter") submit();
        if (event.key === "Escape") onDone();
      }}
      onBlur={() => form.values.name.trim() === "" && onDone()}
    />
  );
}

export function NewTag({ parentId, variant }: Readonly<{ parentId: number | null; variant: "card" | "header" }>) {
  const { t } = useTranslation();
  const [adding, add] = useDisclosure(false);
  const button = useRef<HTMLButtonElement>(null);
  const done = () => {
    add.close();
    requestAnimationFrame(() => button.current?.focus());
  };
  if (adding) return <NewTagField parentId={parentId} onDone={done} />;
  if (variant === "header") {
    return (
      <Button ref={button} variant="subtle" leftSection={<IconPlus size={18} aria-hidden />} onClick={add.open}>
        {t("tagalbum.newtag")}
      </Button>
    );
  }
  return (
    <MediaCard
      ref={button}
      component="button"
      type="button"
      padding={0}
      className={`${classes.card} ${classes.newTag}`}
      onClick={add.open}
    >
      <IconPlus size={18} aria-hidden />
      {t("tagalbum.newtag")}
    </MediaCard>
  );
}

type Props = Readonly<{ parentId: number; tags: readonly TagListEntry[] }>;

export function NestedTags({ parentId, tags }: Props) {
  if (tags.length === 0) return <NewTag parentId={parentId} variant="header" />;
  return (
    <div className={classes.grid}>
      {tags.map(tag => (
        <NestedTagCard key={tag.id} tag={tag} />
      ))}
      <NewTag parentId={parentId} variant="card" />
    </div>
  );
}
