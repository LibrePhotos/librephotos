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
import { answersFor } from "./faceActionRules";
import classes from "./FaceAnswerBar.module.css";
import { answerLabels } from "./faceAnswerLabels";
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
      <Group gap="sm" justify="center" wrap="wrap" className={classes.inner}>
        <Avatar src={item.face.image ? faceImageUrl(item.face.image) : null} radius="md" size={40} alt="">
          <User size={20} />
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
