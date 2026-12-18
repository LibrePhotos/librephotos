import { ApiError, useApiClient } from "@librephotos/api-client";
import { Button, Group, Stack, Switch, Text, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { IconSparkles } from "@tabler/icons-react";
import type { TFunction } from "i18next";
import React, { useMemo, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { rememberBookAlbum } from "./bookAlbum";
import type { BookSource } from "./bookSources";
import { DensityPicker } from "./DensityPicker";
import { finishedDocument } from "./finishedDocument";
import { makeNewBookSchema, readChoices, TITLE_MAX, writeChoices } from "./newBookForm";
import { fetchBookPhotos, planBook, planKnownBook } from "./newBookPlan";
import classes from "./NewPhotoBook.module.css";
import { useCreateBookInDialogMutation } from "./photoBookMutations";
import { SizePicker } from "./SizePicker";

function createFailure(error: unknown, t: TFunction): string {
  const code = error instanceof ApiError ? error.serverCode : null;
  if (code === "unknown_photo") return t("photoBooks.errors.unknownPhoto");
  if (code === "too_large") return t("photoBooks.errors.tooLarge");
  return t("photoBooks.errors.failed");
}

type Props = Readonly<{
  source: BookSource;
  defaultTitle: string;
  onCancel: () => void;
  onCreated: (bookId: string) => void;
}>;

export function NewPhotoBookForm({ source, defaultTitle, onCancel, onCreated }: Props) {
  const { t } = useTranslation();
  const client = useApiClient();
  const create = useCreateBookInDialogMutation();
  const [failure, setFailure] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const form = useForm({
    initialValues: { ...readChoices(), title: defaultTitle, captions: true },
    validate: schemaResolver(makeNewBookSchema(t), { sync: true }),
  });
  const { size, density, captions, title } = form.values;
  const plan = useMemo(
    () => planBook(source.photos, { size, density, captions, title }),
    [source.photos, size, density, captions, title]
  );
  const pages = plan.document.pages.length;
  const hasPhotos = source.photos.length > 0;

  const submit = form.onSubmit(async values => {
    setFailure(null);
    setWorking(true);
    try {
      const known = await fetchBookPhotos(
        client,
        source.photos.map(photo => photo.id)
      );
      const document = await finishedDocument(planKnownBook(source.photos, values, known));
      const book = await create.mutateAsync({ title: values.title.trim(), document });
      if (source.albumId !== undefined) rememberBookAlbum(book.id, source.albumId);
      writeChoices(values);
      onCreated(book.id);
    } catch (error) {
      setFailure(createFailure(error, t));
    } finally {
      setWorking(false);
    }
  });

  return (
    <form onSubmit={event => void submit(event)}>
      <Stack gap="md">
        {hasPhotos && (
          <Text size="sm" c="dimmed">
            {source.name === null
              ? t("photoBooks.photoCount", { count: source.photos.length })
              : t("photoBooks.from", { name: source.name, count: source.photos.length })}
          </Text>
        )}
        <SizePicker value={size} onChange={value => form.setFieldValue("size", value)} />
        {hasPhotos && <DensityPicker value={density} onChange={value => form.setFieldValue("density", value)} />}
        <div className={classes.titleRow}>
          <TextInput
            data-autofocus
            className={classes.titleInput}
            label={t("photoBooks.titleLabel")}
            maxLength={TITLE_MAX}
            {...form.getInputProps("title")}
          />
          {hasPhotos && (
            <Switch
              className={classes.captions}
              classNames={{ body: classes.switchBody }}
              label={t("photoBooks.captions")}
              labelPosition="left"
              {...form.getInputProps("captions", { type: "checkbox" })}
            />
          )}
        </div>
        {failure !== null && (
          <Text size="sm" c="red" role="alert">
            {failure}
          </Text>
        )}
        <Group justify="space-between" wrap="wrap" gap="sm">
          <Text size="sm" c="dimmed" aria-live="polite">
            {hasPhotos ? (
              <Trans
                i18nKey="photoBooks.estimate"
                count={pages}
                components={{ strong: <strong className={classes.strong} /> }}
              />
            ) : (
              t("photoBooks.emptyBook")
            )}
            {plan.skipped > 0 && ` · ${t("photoBooks.leftOut", { count: plan.skipped })}`}
          </Text>
          <Group gap="sm" ml="auto">
            <Button variant="subtle" color="gray" onClick={onCancel}>
              {t("cancel")}
            </Button>
            <Button type="submit" leftSection={<IconSparkles size={ICON_SIZE.toolbar} />} loading={working}>
              {t("photoBooks.create")}
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  );
}
