import type { SmartTag, SmartTagSuggestions } from "@librephotos/api-client";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import React, { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useReviewSmartTagMutation, useSmartTagQuery, useSmartTagSuggestionsQuery } from "../../api_client/tags/hooks";
import { PageLoader } from "../common/PageLoader";
import { Lightbox } from "../lightbox";
import type { LightboxExtras, LightboxItem } from "../lightbox/lightbox.types";
import { AutoApplySettings } from "./AutoApplySettings";
import { isRoundItem, nextOpen, reviewOf, roundItems, tally } from "./round";
import type { Answers, RoundItem, SuggestionAnswer } from "./round";
import { SmartTagAnswerBar } from "./SmartTagAnswerBar";

type Props = Readonly<{ tagId: string; tagName: string; onClose: () => void }>;

type Round = Readonly<{ items: RoundItem[]; calibrated: boolean; fetchedAt: number }>;

function Summary({
  tagId,
  tagName,
  smart,
  answers,
  message,
  unsaved,
  onAgain,
  onClose,
}: Readonly<{
  tagId: string;
  tagName: string;
  smart: SmartTag | undefined;
  answers: Answers;
  message: React.ReactNode;
  unsaved: boolean;
  onAgain: (() => void) | null;
  onClose: () => void;
}>) {
  const { t } = useTranslation();
  const counts = tally(answers);
  return (
    <Modal opened onClose={onClose} title={t("smarttag.title", { name: tagName })} size="md">
      <Stack gap="md">
        {counts.yes + counts.no > 0 && <Text>{t("smarttag.roundcount", { yes: counts.yes, no: counts.no })}</Text>}
        {message}
        {unsaved && (
          <Alert color="red" variant="light">
            {t("smarttag.notsaved")}
          </Alert>
        )}
        {smart && (
          <Text size="sm" c="dimmed">
            {t("smarttag.learned", { examples: smart.examples, rejections: smart.rejections })}
          </Text>
        )}
        {smart && <AutoApplySettings tagId={tagId} smart={smart} />}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t("smarttag.done")}
          </Button>
          {onAgain && <Button onClick={onAgain}>{t("smarttag.again")}</Button>}
        </Group>
      </Stack>
    </Modal>
  );
}

function emptyMessage(
  t: ReturnType<typeof useTranslation>["t"],
  error: boolean,
  smart: SmartTag | undefined
): React.ReactNode {
  if (error) {
    return (
      <Alert color="red" variant="light">
        {t("smarttag.unavailable")}
      </Alert>
    );
  }
  return <Text>{smart?.examples ? t("smarttag.nomore") : t("smarttag.noexamples")}</Text>;
}

export function SmartTagReview({ tagId, tagName, onClose }: Props) {
  const { t } = useTranslation();
  const smart = useSmartTagQuery(tagId, true);
  const suggestions = useSmartTagSuggestionsQuery(tagId, true);
  const review = useReviewSmartTagMutation(tagId);
  const [round, setRound] = useState<Round | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [shownId, setShownId] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [previousFetch, setPreviousFetch] = useState(0);

  const fresh: SmartTagSuggestions | undefined =
    round === null && !suggestions.isFetching && suggestions.dataUpdatedAt > previousFetch
      ? suggestions.data
      : undefined;
  if (fresh) {
    const items = roundItems(fresh);
    setRound({ items, calibrated: fresh.calibrated, fetchedAt: suggestions.dataUpdatedAt });
    setShownId(items[0]?.id ?? null);
    setFinished(items.length === 0);
  }

  const items = useMemo(() => round?.items ?? [], [round]);

  const onAnswer = useCallback(
    (item: RoundItem, answer: SuggestionAnswer) => {
      if (item.id !== shownId || answers[item.id] !== undefined) return;
      const next = { ...answers, [item.id]: answer };
      setAnswers(next);
      review.mutate(reviewOf(item.image_hash, answer), { onError: () => setUnsaved(true) });
      const following = nextOpen(items, item.id, next);
      if (following) setShownId(following.id);
      else setFinished(true);
    },
    [shownId, answers, items, review]
  );

  const extrasOf = useCallback(
    (item: LightboxItem): LightboxExtras | null => {
      if (!isRoundItem(item)) return null;
      const current = items.indexOf(item) + 1;
      return {
        region: null,
        regionSeconds: null,
        group: { name: tagName, current, total: items.length },
        footer: (
          <SmartTagAnswerBar
            key={item.id}
            item={item}
            tagName={tagName}
            current={current}
            total={items.length}
            calibrated={round?.calibrated ?? false}
            answer={answers[item.id]}
            onAnswer={onAnswer}
          />
        ),
      };
    },
    [items, tagName, round, answers, onAnswer]
  );

  const closeLightbox = () => {
    if (Object.keys(answers).length === 0) onClose();
    else setFinished(true);
  };

  const again = () => {
    setPreviousFetch(round?.fetchedAt ?? 0);
    setRound(null);
    setAnswers({});
    setFinished(false);
    setUnsaved(false);
    void suggestions.refetch();
  };

  if (round === null) {
    if (suggestions.isError) {
      return (
        <Summary
          tagId={tagId}
          tagName={tagName}
          smart={smart.data}
          answers={answers}
          message={emptyMessage(t, true, smart.data)}
          unsaved={unsaved}
          onAgain={null}
          onClose={onClose}
        />
      );
    }
    return (
      <Modal opened onClose={onClose} title={t("smarttag.title", { name: tagName })} size="md">
        <PageLoader label={t("smarttag.searching")} />
      </Modal>
    );
  }

  if (finished || shownId === null) {
    return (
      <Summary
        tagId={tagId}
        tagName={tagName}
        smart={smart.data}
        answers={answers}
        message={items.length === 0 ? emptyMessage(t, false, smart.data) : null}
        unsaved={unsaved}
        onAgain={items.length === 0 ? null : again}
        onClose={onClose}
      />
    );
  }

  return (
    <Lightbox
      isPublic={false}
      idx2hash={items}
      selectedImage={shownId}
      extrasOf={extrasOf}
      onChangedIndex={() => undefined}
      onCloseRequest={closeLightbox}
      onImageChange={setShownId}
    />
  );
}
