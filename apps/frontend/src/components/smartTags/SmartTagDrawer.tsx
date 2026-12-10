import type { SmartTag } from "@librephotos/api-client";
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Drawer,
  Group,
  Loader,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Switch,
  Text,
} from "@mantine/core";
import { IconCheck, IconX } from "@tabler/icons-react";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useReviewSmartTagMutation,
  useSmartTagQuery,
  useSmartTagSuggestionsQuery,
  useUpdateSmartTagMutation,
} from "../../api_client/tags/hooks";
import { MediaThumbnail } from "../common/MediaThumbnail";
import { Panel } from "../common/surfaces/Panel";
import { nextAnswer, reviewOf, type Answers, type SuggestionAnswer } from "./answers";
import classes from "./SmartTagDrawer.module.css";
import { STRICTNESS, strictnessOf } from "./strictness";

type Props = Readonly<{
  tagId: string;
  tagName: string;
  opened: boolean;
  onClose: () => void;
}>;

const THUMBNAIL_SIZE = 104;

function SuggestionTile({
  imageHash,
  video,
  score,
  calibrated,
  answer,
  onAnswer,
}: Readonly<{
  imageHash: string;
  video: boolean;
  score: number;
  calibrated: boolean;
  answer: SuggestionAnswer | undefined;
  onAnswer: (answer: SuggestionAnswer | undefined) => void;
}>) {
  const { t } = useTranslation();
  return (
    <Box className={classes.tile} data-answer={answer ?? "none"}>
      <button
        type="button"
        className={classes.thumbnailButton}
        onClick={() => onAnswer(nextAnswer(answer))}
        aria-label={t("smarttag.toggle")}
      >
        <MediaThumbnail imageHash={imageHash} video={video} size={THUMBNAIL_SIZE} />
      </button>
      <Group gap={4} justify="center" wrap="nowrap" className={classes.answers}>
        <ActionIcon
          size="sm"
          variant={answer === "yes" ? "filled" : "subtle"}
          color="green"
          aria-label={t("smarttag.yes")}
          aria-pressed={answer === "yes"}
          onClick={() => onAnswer("yes")}
        >
          <IconCheck size={14} />
        </ActionIcon>
        {calibrated && (
          <Text size="xs" c="dimmed" className={classes.score}>
            {Math.round(score * 100)}%
          </Text>
        )}
        <ActionIcon
          size="sm"
          variant={answer === "no" ? "filled" : "subtle"}
          color="red"
          aria-label={t("smarttag.no")}
          aria-pressed={answer === "no"}
          onClick={() => onAnswer("no")}
        >
          <IconX size={14} />
        </ActionIcon>
      </Group>
    </Box>
  );
}

function AutoApplySettings({ tagId, smart }: Readonly<{ tagId: string; smart: SmartTag }>) {
  const { t } = useTranslation();
  const update = useUpdateSmartTagMutation(tagId);
  const enoughExamples = smart.examples >= smart.min_examples;
  const ready = enoughExamples && smart.rejections > 0;
  return (
    <Panel p="md">
      <Stack gap="sm">
        <Switch
          checked={smart.auto_apply}
          disabled={!ready || update.isPending}
          onChange={event => update.mutate({ auto_apply: event.currentTarget.checked })}
          label={t("smarttag.autoapply")}
          description={
            ready
              ? t("smarttag.autoapplyhelp")
              : enoughExamples
                ? t("smarttag.needsanswers")
                : t("smarttag.needsexamples", { count: smart.min_examples, examples: smart.examples })
          }
        />
        {smart.auto_apply && (
          <SegmentedControl
            fullWidth
            value={strictnessOf(smart.threshold)}
            disabled={update.isPending}
            onChange={value => {
              const level = STRICTNESS.find(entry => entry.key === value);
              if (level) update.mutate({ threshold: level.threshold });
            }}
            data={STRICTNESS.map(entry => ({ value: entry.key, label: t(`smarttag.strictness.${entry.key}`) }))}
          />
        )}
        {smart.automatic > 0 && (
          <Text size="xs" c="dimmed">
            {t("smarttag.automatic", { count: smart.automatic })}
          </Text>
        )}
      </Stack>
    </Panel>
  );
}

export function SmartTagDrawer({ tagId, tagName, opened, onClose }: Props) {
  const { t } = useTranslation();
  const smart = useSmartTagQuery(tagId, opened);
  const suggestions = useSmartTagSuggestionsQuery(tagId, opened);
  const review = useReviewSmartTagMutation(tagId);
  const [answers, setAnswers] = useState<Answers>({});
  const results = suggestions.data?.results ?? [];
  const calibrated = suggestions.data?.calibrated ?? false;
  const answered = Object.keys(answers).length;

  const save = (rest: SuggestionAnswer | undefined) => {
    const all = rest
      ? Object.fromEntries(results.map(item => [item.image_hash, answers[item.image_hash] ?? rest]))
      : answers;
    review.mutate(reviewOf(all), { onSuccess: () => setAnswers({}) });
  };

  return (
    <Drawer opened={opened} onClose={onClose} position="right" size="lg" title={t("smarttag.title", { name: tagName })}>
      <Stack gap="md">
        <Text size="sm" c="dimmed">
          {t("smarttag.intro")}
        </Text>
        {smart.data && (
          <Text size="xs" c="dimmed">
            {t("smarttag.learned", { examples: smart.data.examples, rejections: smart.data.rejections })}
          </Text>
        )}
        {suggestions.isError && (
          <Alert color="red" variant="light">
            {t("smarttag.unavailable")}
          </Alert>
        )}
        {suggestions.isLoading && (
          <Group justify="center" p="xl">
            <Loader />
          </Group>
        )}
        {suggestions.isSuccess && results.length === 0 && (
          <Text size="sm">{smart.data?.examples ? t("smarttag.nomore") : t("smarttag.noexamples")}</Text>
        )}
        {results.length > 0 && (
          <>
            <SimpleGrid cols={{ base: 3, xs: 4, sm: 5 }} spacing="xs" verticalSpacing="xs">
              {results.map(item => (
                <SuggestionTile
                  key={item.image_hash}
                  imageHash={item.image_hash}
                  video={item.video}
                  score={item.score}
                  calibrated={calibrated}
                  answer={answers[item.image_hash]}
                  onAnswer={answer =>
                    setAnswers(current => {
                      const next = { ...current };
                      if (answer) next[item.image_hash] = answer;
                      else delete next[item.image_hash];
                      return next;
                    })
                  }
                />
              ))}
            </SimpleGrid>
            <Group justify="space-between" wrap="wrap" gap="xs">
              <Button variant="default" disabled={review.isPending} onClick={() => save("no")}>
                {t("smarttag.restno")}
              </Button>
              <Button loading={review.isPending} disabled={answered === 0} onClick={() => save(undefined)}>
                {t("smarttag.save", { count: answered })}
              </Button>
            </Group>
          </>
        )}
        {smart.data && <AutoApplySettings tagId={tagId} smart={smart.data} />}
      </Stack>
    </Drawer>
  );
}
