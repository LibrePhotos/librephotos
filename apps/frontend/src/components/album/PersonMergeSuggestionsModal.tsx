import type {
  PersonMergeSuggestion,
  PersonMergeSuggestionPerson,
  PersonMergeSuggestionsFilter,
} from "@librephotos/api-client";
import { Avatar, Badge, Button, Checkbox, Group, Modal, ScrollArea, Stack, Text } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconArrowLeft, IconArrowMerge } from "@tabler/icons-react";
import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CONFIDENT_SIMILARITY,
  mergeSuggestionKey,
  useDismissPersonMergeSuggestionMutation,
  useFetchPersonMergeSuggestionsQuery,
  useMergeSuggestedPeopleMutation,
} from "../../api_client/albums/hooks";
import { ICON_SIZE } from "../../uiConstants";
import { ErrorState } from "../common/ErrorState";
import { PageLoader } from "../common/PageLoader";
import { Segmented } from "../common/Segmented";
import { Panel } from "../common/surfaces/Panel";
import { useListFailure } from "../common/useListFailure";
import { groupName } from "../facedashboard/groupName";
import { faceImageUrl } from "../facedashboard/personCover";
import { ConfirmModal } from "../modals/ConfirmModal";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { PersonMergeModal } from "./PersonMergeModal";

type Props = Readonly<{ opened: boolean; onClose: () => void }>;

const PLACEHOLDER = "/unknown_user.jpg";
const SAMPLES_SHOWN = 4;

const percent = (similarity: number) => Math.round(similarity * 100);

function usePersonName() {
  const { t } = useTranslation();
  return (person: PersonMergeSuggestionPerson) => groupName(t, person).trim() || t("mergesuggestions.unnamed");
}

function SuggestedPerson({ person }: Readonly<{ person: PersonMergeSuggestionPerson }>) {
  const { t } = useTranslation();
  const name = usePersonName()(person);
  const cover = person.face_url || person.sample_face_urls[0];
  const samples = person.sample_face_urls.filter(url => url !== cover).slice(0, SAMPLES_SHOWN);
  return (
    <Stack gap={6} flex={1} miw={0} align="center">
      <Avatar src={cover ? faceImageUrl(cover) : PLACEHOLDER} size={72} radius="md" alt="" />
      <Text size="sm" fw={500} lineClamp={1} ta="center" title={name}>
        {name}
      </Text>
      <Text size="xs" c="dimmed">
        {t("mergesuggestions.faces", { count: person.face_count })}
      </Text>
      {samples.length > 0 && (
        <Avatar.Group spacing="xs">
          {samples.map(url => (
            <Avatar key={url} src={faceImageUrl(url)} size={32} radius="xl" alt="" />
          ))}
        </Avatar.Group>
      )}
    </Stack>
  );
}

type PairProps = Readonly<{
  pair: PersonMergeSuggestion;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  onMerge: () => void;
  onDismiss: () => void;
  dismissing: boolean;
}>;

function SuggestedPair({ pair, selected, onSelect, onMerge, onDismiss, dismissing }: PairProps) {
  const { t } = useTranslation();
  const nameOf = usePersonName();
  const names = { target: nameOf(pair.person), source: nameOf(pair.other) };
  const confident = pair.similarity >= CONFIDENT_SIMILARITY;
  return (
    <Panel p="sm" data-testid="merge-suggestion">
      <Group wrap="nowrap" align="flex-start" gap="xs">
        <Checkbox
          checked={selected}
          onChange={event => onSelect(event.currentTarget.checked)}
          aria-label={t("mergesuggestions.select", { ...names })}
          mt={4}
        />
        <SuggestedPerson person={pair.person} />
        <Stack gap={4} align="center" mt={24}>
          <IconArrowLeft size={ICON_SIZE.toolbar} aria-label={t("mergesuggestions.mergesinto", { ...names })} />
          <Badge variant={confident ? "filled" : "light"} color={confident ? "green" : "gray"}>
            {t("mergesuggestions.similarity", { percent: percent(pair.similarity) })}
          </Badge>
        </Stack>
        <SuggestedPerson person={pair.other} />
      </Group>
      <Group justify="flex-end" gap="xs" mt="xs">
        <Button variant="subtle" color="gray" size="xs" onClick={onDismiss} loading={dismissing}>
          {t("mergesuggestions.notsame")}
        </Button>
        <Button variant="light" size="xs" leftSection={<IconArrowMerge size={ICON_SIZE.inline} />} onClick={onMerge}>
          {t("mergesuggestions.merge")}
        </Button>
      </Group>
    </Panel>
  );
}

function SuggestionsDialog({ onClose }: Readonly<{ onClose: () => void }>) {
  const { t } = useTranslation();
  const [people, setPeople] = useState<PersonMergeSuggestionsFilter>("all");
  const query = useFetchPersonMergeSuggestionsQuery(people);
  const listFailure = useListFailure(query);
  const dismiss = useDismissPersonMergeSuggestionMutation();
  const bulk = useMergeSuggestedPeopleMutation();
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const [merging, setMerging] = useState<PersonMergeSuggestion>();
  const [bulkPairs, setBulkPairs] = useState<readonly PersonMergeSuggestion[]>([]);
  const [bulkOpened, bulkConfirm] = useDisclosure(false);
  const nameOf = usePersonName();

  const pairs = useMemo(() => query.data ?? [], [query.data]);
  const selected = pairs.filter(pair => selection.has(mergeSuggestionKey(pair)));
  const confident = pairs.filter(pair => pair.similarity >= CONFIDENT_SIMILARITY);
  const dismissingKey = dismiss.isPending && dismiss.variables ? mergeSuggestionKey(dismiss.variables) : undefined;

  const select = (pair: PersonMergeSuggestion, on: boolean) =>
    setSelection(current => {
      const next = new Set(current);
      const key = mergeSuggestionKey(pair);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  const askBulk = (chosen: readonly PersonMergeSuggestion[]) => {
    setBulkPairs(chosen);
    bulkConfirm.open();
  };

  const changeFilter = (next: PersonMergeSuggestionsFilter) => {
    setPeople(next);
    setSelection(new Set());
  };

  const renderBody = () => {
    if (listFailure) return <ErrorState failure={listFailure} compact />;
    if (query.isLoading) return <PageLoader />;
    if (pairs.length === 0) {
      return (
        <Text size="sm" c="dimmed" ta="center" py="lg">
          {t("mergesuggestions.none")}
        </Text>
      );
    }
    return (
      <ScrollArea.Autosize mah="60vh" type="auto">
        <Stack gap="sm">
          {pairs.map(pair => {
            const key = mergeSuggestionKey(pair);
            return (
              <SuggestedPair
                key={key}
                pair={pair}
                selected={selection.has(key)}
                onSelect={on => select(pair, on)}
                onMerge={() => setMerging(pair)}
                onDismiss={() => dismiss.mutate(pair)}
                dismissing={dismissingKey === key}
              />
            );
          })}
        </Stack>
      </ScrollArea.Autosize>
    );
  };

  return (
    <>
      <Modal
        opened
        onClose={onClose}
        size={DIALOG_SIZE.lg}
        title={t("mergesuggestions.title")}
        closeOnEscape={!merging && !bulkOpened}
      >
        <Stack gap="sm">
          <Text size="sm" c="dimmed">
            {t("mergesuggestions.description")}
          </Text>
          <Group justify="space-between" gap="xs">
            <Segmented
              value={people}
              onChange={changeFilter}
              aria-label={t("mergesuggestions.filter")}
              segments={[
                { value: "all", label: t("mergesuggestions.all") },
                { value: "named", label: t("mergesuggestions.named") },
                { value: "unnamed", label: t("mergesuggestions.unnamedpeople") },
              ]}
            />
            <Group gap="xs">
              <Button
                variant="default"
                size="xs"
                disabled={selected.length === 0 || bulk.isPending}
                onClick={() => askBulk(selected)}
              >
                {t("mergesuggestions.mergeselected", { count: selected.length })}
              </Button>
              <Button
                size="xs"
                leftSection={<IconArrowMerge size={ICON_SIZE.inline} />}
                disabled={confident.length === 0 || bulk.isPending}
                onClick={() => askBulk(confident)}
              >
                {t("mergesuggestions.mergeconfident", { count: confident.length })}
              </Button>
            </Group>
          </Group>
          <Text size="xs" c="dimmed">
            {t("mergesuggestions.confidenthint", { percent: percent(CONFIDENT_SIMILARITY) })}
          </Text>
          {renderBody()}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t("mergesuggestions.done")}
            </Button>
          </Group>
        </Stack>
      </Modal>
      {merging && (
        <PersonMergeModal
          opened
          onClose={() => setMerging(undefined)}
          source={{
            id: String(merging.other.id),
            name: nameOf(merging.other),
            face_count: merging.other.face_count,
            kind: merging.other.kind,
          }}
          target={{ id: String(merging.person.id), name: nameOf(merging.person) }}
        />
      )}
      <ConfirmModal
        opened={bulkOpened}
        onClose={bulkConfirm.close}
        onConfirm={() =>
          bulk.mutate(bulkPairs, {
            onSettled: () => {
              setSelection(new Set());
              bulkConfirm.close();
            },
          })
        }
        title={t("mergesuggestions.bulktitle", { count: bulkPairs.length })}
        message={t("mergesuggestions.bulkmessage")}
        confirmLabel={t("mergesuggestions.bulkconfirm", { count: bulkPairs.length })}
        irreversible
        loading={bulk.isPending}
      />
    </>
  );
}

export function PersonMergeSuggestionsModal({ opened, onClose }: Props) {
  return opened ? <SuggestionsDialog onClose={onClose} /> : null;
}
