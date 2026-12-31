import type { SimpleUser } from "@librephotos/api-client";
import { UnstyledButton } from "@mantine/core";
import { IconPencil as Pencil } from "@tabler/icons-react";
import cx from "clsx";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { UserAvatar } from "../common/UserAvatar";
import { firstName } from "../libraryShare/libraryShareFields";
import classes from "./HeaderComponent.module.css";

function useIsCut() {
  const ref = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const text = ref.current;
    if (!text || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => setCut(text.scrollHeight > text.clientHeight + 1));
    observer.observe(text);
    return () => observer.disconnect();
  }, []);
  return [ref, cut] as const;
}

type NameProps = Readonly<{ name: string; tabIndex: number | undefined; onEdit: (() => void) | undefined }>;

export function SharedNameButton({ name, tabIndex, onEdit }: NameProps) {
  const { t } = useTranslation();
  const [text, cut] = useIsCut();
  const question = (asked: string) => t("facesdashboard.sharedname.question", { name: asked });
  return (
    <UnstyledButton
      className={classes.nameButton}
      tabIndex={tabIndex}
      aria-label={t("facesdashboard.sharedname.editname", { name })}
      title={name}
      onClick={onEdit}
    >
      <span ref={text} className={cx(classes.nameText, classes.askedName)}>
        {question(name)}
      </span>
      {cut && <span className={classes.questionMark}>{question("").trim()}</span>}
      <Pencil size={14} className={cx(classes.pencil, classes.pencilShown)} aria-hidden />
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
