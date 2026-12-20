import { Avatar, Button, Group, Text } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import {
  IconCheck as Check,
  IconRestore as Restore,
  IconTag as Tag,
  IconUser as User,
  IconX as X,
} from "@tabler/icons-react";
import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useFormatLocale } from "../../hooks/useFormatLocale";
import { UserAvatar } from "../common/UserAvatar";
import { firstName } from "../libraryShare/libraryShareFields";
import { answersFor } from "./faceActionRules";
import classes from "./FaceAnswerBar.module.css";
import { answerLabels, answerQuestion } from "./faceAnswerLabels";
import { placeInGroup } from "./faceLightboxItems";
import type { FaceItem } from "./faceLightboxItems";
import type { FacesTab } from "./facesTab";
import { faceImageUrl } from "./personCover";

export type FaceAnswer = "confirm" | "reject" | "name" | "restore";

type Props = Readonly<{
  item: FaceItem;
  tab: FacesTab;
  answerable: boolean;
  onAnswer: (item: FaceItem, answer: FaceAnswer) => void;
}>;

function Question({ item, tab }: Readonly<{ item: FaceItem; tab: FacesTab }>) {
  const { t } = useTranslation();
  const locale = useFormatLocale();
  const place = placeInGroup(item);
  const from = item.group.sharedName?.from;
  const position =
    place.total > 1
      ? t("lightbox.position", {
          current: place.current.toLocaleString(locale),
          total: place.total.toLocaleString(locale),
        })
      : null;
  return (
    <div className={classes.question}>
      <span className={classes.questionText}>{answerQuestion(t, tab, item.group)}</span>
      {position && (
        <>
          <span aria-hidden="true">·</span>
          <span className={classes.position}>{position}</span>
        </>
      )}
      {from && (
        <>
          <span aria-hidden="true">·</span>
          <span className={classes.from} title={t("facesdashboard.sharedname.namedby", { name: firstName(from) })}>
            <UserAvatar user={from} size={18} />
            {firstName(from)}
          </span>
        </>
      )}
    </div>
  );
}

export function FaceAnswerBar({ item, tab, answerable, onAnswer }: Props) {
  const { t } = useTranslation();
  const answers = answersFor(tab, item.group);
  const labels = answerLabels(t, answers);
  const answer = (kind: FaceAnswer) => () => onAnswer(item, kind);
  useHotkeys(
    answerable
      ? [
          ["c", () => labels.confirm && onAnswer(item, "confirm")],
          ["x", () => labels.reject && onAnswer(item, "reject")],
        ]
      : []
  );
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (active === null || active === document.body) root.current?.focus({ preventScroll: true });
  }, []);
  const size = "md";
  return (
    <div ref={root} tabIndex={-1} className={classes.bar} role="region" aria-label={t("facesdashboard.answerbar")}>
      {answerable && <Question item={item} tab={tab} />}
      <Group gap="sm" justify="center" wrap="wrap" className={classes.inner}>
        <Avatar
          className={classes.crop}
          src={item.face.image ? faceImageUrl(item.face.image) : null}
          radius="md"
          size={48}
          alt=""
        >
          <User size={24} />
        </Avatar>
        {!answerable ? (
          <Text size="sm" c="dimmed" role="status">
            {t("facesdashboard.alreadyanswered")}
          </Text>
        ) : (
          <>
            {labels.confirm && (
              <Button
                size={size}
                radius="xl"
                color="green"
                leftSection={<Check size={18} />}
                onClick={answer("confirm")}
              >
                {labels.confirm}
              </Button>
            )}
            {labels.reject && (
              <Button
                size={size}
                radius="xl"
                variant="default"
                leftSection={<X size={18} />}
                onClick={answer("reject")}
              >
                {labels.reject}
              </Button>
            )}
            {answers.naming && (
              <Button
                size={size}
                radius="xl"
                variant="default"
                leftSection={<Tag size={18} />}
                onClick={answer("name")}
              >
                {t("facesdashboard.labelas")}
              </Button>
            )}
            {labels.restore && (
              <Button
                size={size}
                radius="xl"
                variant="default"
                leftSection={<Restore size={18} />}
                onClick={answer("restore")}
              >
                {labels.restore}
              </Button>
            )}
          </>
        )}
      </Group>
    </div>
  );
}
