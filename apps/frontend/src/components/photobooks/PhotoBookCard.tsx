import type { PhotoBookSummary } from "@librephotos/api-client";
import { ActionIcon, Menu, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { IconCopy, IconDotsVertical, IconEdit, IconTrash } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { useFormatLocale } from "../../hooks/useFormatLocale";
import { ICON_SIZE } from "../../uiConstants";
import { BookCover } from "./BookCover";
import { bookMeta } from "./bookSizes";
import classes from "./PhotoBookCard.module.css";

const LARGEST_MM = 300;
const MAX_PX_PER_MM = 0.6;
const STAGE_FILL = 0.8;

function coverScale(stageWidth: number, stageHeight: number): number {
  if (stageWidth <= 0 || stageHeight <= 0) return MAX_PX_PER_MM;
  return Math.min(MAX_PX_PER_MM, (stageWidth * STAGE_FILL) / LARGEST_MM, (stageHeight * STAGE_FILL) / LARGEST_MM);
}

type Props = Readonly<{
  book: PhotoBookSummary;
  onRename: (book: PhotoBookSummary) => void;
  onDuplicate: (book: PhotoBookSummary) => void;
  onDelete: (book: PhotoBookSummary) => void;
}>;

export function PhotoBookCard({ book, onRename, onDuplicate, onDelete }: Props) {
  const { t } = useTranslation();
  const locale = useFormatLocale();
  const stage = useElementSize();
  return (
    <div className={classes.card}>
      <Link className={classes.link} to="/photo-books/$id" params={{ id: book.id }} aria-label={book.title}>
        <div ref={stage.ref} className={classes.stage}>
          <BookCover book={book} pxPerMm={coverScale(stage.width, stage.height)} />
        </div>
        <div className={classes.caption}>
          <Text component="p" className={classes.title} lineClamp={1} title={book.title}>
            {book.title}
          </Text>
          <Text component="p" size="xs" c="dimmed" lineClamp={2} lh={1.4} className={classes.meta}>
            {bookMeta(book, t, locale)}
          </Text>
        </div>
      </Link>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <ActionIcon
            className={classes.menu}
            variant="subtle"
            color="gray"
            aria-label={t("photoBooks.actions", { title: book.title })}
          >
            <IconDotsVertical size={ICON_SIZE.menu} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item leftSection={<IconEdit size={ICON_SIZE.menu} />} onClick={() => onRename(book)}>
            {t("rename")}
          </Menu.Item>
          <Menu.Item leftSection={<IconCopy size={ICON_SIZE.menu} />} onClick={() => onDuplicate(book)}>
            {t("photoBooks.duplicate")}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item color="red" leftSection={<IconTrash size={ICON_SIZE.menu} />} onClick={() => onDelete(book)}>
            {t("photoBooks.delete")}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
    </div>
  );
}
