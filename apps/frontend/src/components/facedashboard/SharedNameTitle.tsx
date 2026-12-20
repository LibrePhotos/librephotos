import type { SimpleUser } from "@librephotos/api-client";
import { UnstyledButton } from "@mantine/core";
import { IconPencil as Pencil } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { UserAvatar } from "../common/UserAvatar";
import { firstName } from "../libraryShare/libraryShareFields";
import classes from "./HeaderComponent.module.css";

type NameProps = Readonly<{ name: string; tabIndex: number | undefined; onEdit: (() => void) | undefined }>;

export function SharedNameButton({ name, tabIndex, onEdit }: NameProps) {
  const { t } = useTranslation();
  return (
    <UnstyledButton
      className={classes.nameButton}
      tabIndex={tabIndex}
      aria-label={t("facesdashboard.sharedname.editname", { name })}
      title={name}
      onClick={onEdit}
    >
      <span className={classes.nameText}>{t("facesdashboard.sharedname.question", { name })}</span>
      <Pencil size={14} className={classes.pencil} aria-hidden />
    </UnstyledButton>
  );
}

export function SharedNameSource({ count, from }: Readonly<{ count: string; from: SimpleUser }>) {
  const { t } = useTranslation();
  const name = firstName(from);
  return (
    <span className={classes.source} title={t("facesdashboard.sharedname.namedby", { name })}>
      <span className={classes.count}>{count}</span>
      <span className={classes.count} aria-hidden>
        ·
      </span>
      <UserAvatar user={from} size={16} className={classes.cover} />
      <span className={classes.sourceName}>{name}</span>
    </span>
  );
}
