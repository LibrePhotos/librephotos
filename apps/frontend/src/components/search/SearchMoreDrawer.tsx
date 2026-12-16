import type { SearchFilters } from "@librephotos/api-client";
import { Button, Divider, Drawer, Group, Stack, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { BottomSheet } from "../common/BottomSheet";
import { useCompactToolbar } from "../common/useCompactToolbar";
import { ExposureTimeRangeFilter } from "./ExposureTimeRangeFilter";
import { FileFilter } from "./FileFilter";
import { MetadataValueSelect } from "./MetadataValueSelect";
import { RangeFilter } from "./RangeFilter";
import { RatingFilter } from "./RatingFilter";
import type { SearchPageFilters } from "./searchFilter";
import { countMoreFilters, moreCleared } from "./searchFilterGroups";
import { RANGE_FIELDS } from "./searchFilterRanges";
import classes from "./SearchMoreDrawer.module.css";

type Props = Readonly<{
  opened: boolean;
  onClose: () => void;
  filters: SearchPageFilters;
  favoriteRating: number | undefined;
  onChange: (patch: SearchPageFilters) => void;
  resultCount?: number;
}>;

function Section({ label, children }: Readonly<{ label: string; children: (id: string) => React.ReactNode }>) {
  const id = React.useId();
  return (
    <Stack gap="xs" role="group" aria-labelledby={id}>
      <Text id={id} size="md" fw={600}>
        {label}
      </Text>
      {children(id)}
    </Stack>
  );
}

function MoreFilters({ filters, favoriteRating, onChange }: Omit<Props, "opened" | "onClose">) {
  const { t } = useTranslation();
  return (
    <Stack gap="md">
      <Section label={t("searchfilter.section.exposure")}>
        {() =>
          RANGE_FIELDS.map(field => {
            const Filter = field.unit === "seconds" ? ExposureTimeRangeFilter : RangeFilter;
            return (
              <Filter
                key={field.id}
                field={field}
                low={filters[field.min]}
                high={filters[field.max]}
                onChange={(low, high) => {
                  const patch: SearchFilters = {};
                  patch[field.min] = low;
                  patch[field.max] = high;
                  onChange(patch);
                }}
              />
            );
          })
        }
      </Section>
      {favoriteRating === undefined && (
        <>
          <Divider />
          <Section label={t("searchfilter.section.rating")}>
            {id => (
              <RatingFilter
                value={filters.rating_min}
                onChange={rating => onChange({ rating_min: rating })}
                labelId={id}
              />
            )}
          </Section>
        </>
      )}
      <Divider />
      <Section label={t("searchfilter.section.file")}>
        {() => (
          <>
            <MetadataValueSelect field="make" value={filters.make} onChange={make => onChange({ make })} active />
            <FileFilter key={filters.extension ?? ""} filters={filters} onChange={onChange} />
          </>
        )}
      </Section>
    </Stack>
  );
}

export function SearchMoreDrawer({ opened, onClose, resultCount, ...content }: Props) {
  const { t } = useTranslation();
  const compact = useCompactToolbar();
  const { filters, favoriteRating, onChange } = content;
  const active = countMoreFilters(filters, favoriteRating) > 0;
  const footer = (
    <Group grow>
      <Button variant="default" disabled={!active} onClick={() => onChange(moreCleared(favoriteRating))}>
        {t("searchfilter.reset")}
      </Button>
      <Button onClick={onClose}>
        {resultCount === undefined ? t("searchfilter.showphotos") : t("searchfilter.show", { count: resultCount })}
      </Button>
    </Group>
  );

  if (compact) {
    return (
      <BottomSheet opened={opened} onClose={onClose} size="tall" title={t("searchfilter.moretitle")} footer={footer}>
        <div className={classes.sheetBody}>
          <MoreFilters {...content} />
        </div>
      </BottomSheet>
    );
  }
  return (
    <Drawer
      opened={opened}
      onClose={onClose}
      position="right"
      size={400}
      title={t("searchfilter.moretitle")}
      closeButtonProps={{ "aria-label": t("close") }}
      classNames={{ content: classes.content, body: classes.body }}
    >
      <div className={classes.filters}>
        <MoreFilters {...content} />
      </div>
      <div className={classes.footer}>{footer}</div>
    </Drawer>
  );
}
