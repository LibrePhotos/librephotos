import { CheckIcon, Group, Loader, Stack, Text, TextInput, UnstyledButton } from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { i18nResolvedLanguage } from "../../i18n";
import { formatCount } from "../../util/formatCount";
import { foldText } from "../../util/util";
import { ErrorState } from "../common/ErrorState";
import type { ListFailure } from "../common/useListFailure";
import classes from "./FilterValueList.module.css";

const SHOWN_VALUES = 100;

export type FilterValue = Readonly<{
  id: string;
  label: string;
  active: boolean;
  count?: number;
  countLabel?: string;
  picture?: React.ReactNode;
  onPick: () => void;
}>;

type Props = Readonly<{
  label: string;
  values: readonly FilterValue[];
  hint?: string;
  searchable?: boolean;
  loading?: boolean;
  failure?: ListFailure | undefined;
  nothingFound?: string;
}>;

export function FilterValueList({
  label,
  hint,
  values,
  searchable = false,
  loading = false,
  failure,
  nothingFound,
}: Props) {
  const { t } = useTranslation();
  const [words, setWords] = useState("");
  const wanted = foldText(words.trim());
  const shown = values.filter(value => foldText(value.label).includes(wanted)).slice(0, SHOWN_VALUES);

  return (
    <Stack gap={4}>
      {searchable && (
        <TextInput
          size="sm"
          value={words}
          onChange={event => setWords(event.currentTarget.value)}
          leftSection={<IconSearch size={16} />}
          placeholder={t("search.default")}
          aria-label={t("searchfilter.find", { group: label })}
        />
      )}
      {hint && (
        <Text size="xs" c="dimmed" px="xs">
          {hint}
        </Text>
      )}
      {failure && <ErrorState failure={failure} compact />}
      {loading && <Loader size="sm" mx="auto" my="sm" />}
      {!loading && !failure && shown.length === 0 && (
        <Text size="sm" c="dimmed" p="xs">
          {nothingFound ?? t("searchfilter.nosuggestions")}
        </Text>
      )}
      <div role="group" aria-label={label} className={classes.values}>
        {shown.map(value => (
          <UnstyledButton key={value.id} className={classes.value} aria-pressed={value.active} onClick={value.onPick}>
            <Group gap="sm" wrap="nowrap">
              {value.picture}
              <Text size="sm" flex={1} truncate>
                {value.label}
              </Text>
              {value.count !== undefined && (
                <Text size="xs" c="dimmed" aria-label={value.countLabel}>
                  {formatCount(value.count, i18nResolvedLanguage())}
                </Text>
              )}
              <span className={classes.check}>{value.active && <CheckIcon size={12} />}</span>
            </Group>
          </UnstyledButton>
        ))}
      </div>
    </Stack>
  );
}
