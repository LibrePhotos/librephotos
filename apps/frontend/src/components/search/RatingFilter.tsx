import { Button, Group, Rating, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";

type Props = Readonly<{
  value: number | undefined;
  onChange: (rating: number | undefined) => void;
  labelId: string;
}>;

export function RatingFilter({ value, onChange, labelId }: Props) {
  const { t } = useTranslation();
  return (
    <Group gap="sm" wrap="nowrap">
      <Rating
        value={value ?? 0}
        onChange={rating => onChange(rating > 0 ? rating : undefined)}
        aria-labelledby={labelId}
        getSymbolLabel={stars => t("searchfilter.chip.rating", { count: stars })}
      />
      <Text size="sm" c="dimmed" flex={1}>
        {value ? t("searchfilter.chip.rating", { count: value }) : t("searchfilter.rating.any")}
      </Text>
      {value !== undefined && (
        <Button variant="subtle" size="compact-xs" onClick={() => onChange(undefined)}>
          {t("searchfilter.rating.any")}
        </Button>
      )}
    </Group>
  );
}
