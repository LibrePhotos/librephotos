import { Button, Group, Text } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { IconCheck, IconX } from "@tabler/icons-react";
import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useFormatLocale } from "../../hooks/useFormatLocale";
import classes from "../facedashboard/FaceAnswerBar.module.css";
import type { RoundItem, SuggestionAnswer } from "./round";

type Props = Readonly<{
  item: RoundItem;
  tagName: string;
  current: number;
  total: number;
  calibrated: boolean;
  answer: SuggestionAnswer | undefined;
  onAnswer: (item: RoundItem, answer: SuggestionAnswer) => void;
}>;

export function SmartTagAnswerBar({ item, tagName, current, total, calibrated, answer, onAnswer }: Props) {
  const { t } = useTranslation();
  const locale = useFormatLocale();
  const open = answer === undefined;
  useHotkeys(
    open
      ? [
          ["c", () => onAnswer(item, "yes")],
          ["x", () => onAnswer(item, "no")],
        ]
      : []
  );
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (active === null || active === document.body) root.current?.focus({ preventScroll: true });
  }, []);
  const position = t("lightbox.position", {
    current: current.toLocaleString(locale),
    total: total.toLocaleString(locale),
  });
  return (
    <div ref={root} tabIndex={-1} className={classes.bar} role="region" aria-label={t("smarttag.answerbar")}>
      <div className={classes.question}>
        <span className={classes.questionText}>{t("smarttag.question", { name: tagName })}</span>
        <span aria-hidden="true">·</span>
        <span className={classes.position}>{position}</span>
        {calibrated && (
          <>
            <span aria-hidden="true">·</span>
            <span className={classes.position}>
              {t("smarttag.sure", { percent: Math.round(item.score * 100).toLocaleString(locale) })}
            </span>
          </>
        )}
      </div>
      <Group gap="sm" justify="center" wrap="wrap" className={classes.inner}>
        {open ? (
          <>
            <Button
              size="md"
              radius="xl"
              color="green"
              leftSection={<IconCheck size={18} />}
              aria-keyshortcuts="c"
              onClick={() => onAnswer(item, "yes")}
            >
              {t("smarttag.belongs")}
            </Button>
            <Button
              size="md"
              radius="xl"
              variant="default"
              leftSection={<IconX size={18} />}
              aria-keyshortcuts="x"
              onClick={() => onAnswer(item, "no")}
            >
              {t("smarttag.notthis")}
            </Button>
          </>
        ) : (
          <Text size="sm" role="status">
            {answer === "yes" ? t("smarttag.answeredyes") : t("smarttag.answeredno")}
          </Text>
        )}
      </Group>
    </div>
  );
}
