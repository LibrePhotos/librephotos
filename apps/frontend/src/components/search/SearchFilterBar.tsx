import { Button, CloseButton, Popover, Text, UnstyledButton } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconAdjustmentsHorizontal, IconChevronDown } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { BottomSheet } from "../common/BottomSheet";
import { useCompactToolbar } from "../common/useCompactToolbar";
import { FilterGroupContent, type FilterContentProps } from "./FilterGroupContent";
import { narrowsSearch, type SearchPageFilters } from "./searchFilter";
import classes from "./SearchFilterBar.module.css";
import {
  activeScopes,
  countMoreFilters,
  FILTER_GROUP_LABELS,
  FILTER_GROUPS,
  groupActive,
  groupCleared,
  type FilterGroup,
} from "./searchFilterGroups";
import { SearchMoreDrawer } from "./SearchMoreDrawer";
import { SearchScopePill } from "./SearchScopePill";
import { useFilterGroupText } from "./useFilterGroupText";

type Props = Readonly<{
  filters: SearchPageFilters;
  favoriteRating: number | undefined;
  onChange: (patch: SearchPageFilters) => void;
  onClear: () => void;
  resultCount: number | undefined;
}>;

type GroupPillProps = Omit<FilterContentProps, "onPicked"> & Readonly<{ group: FilterGroup }>;

function GroupPill({ group, ...props }: GroupPillProps) {
  const { t } = useTranslation();
  const compact = useCompactToolbar();
  const [opened, { open, close, toggle }] = useDisclosure(false);
  const { filters, favoriteRating, onChange } = props;
  const active = groupActive(group, filters, favoriteRating);
  const name = t(FILTER_GROUP_LABELS[group]);
  const text = useFilterGroupText(group, filters, favoriteRating);
  const content = <FilterGroupContent group={group} {...props} onPicked={close} />;
  const trigger = (
    <UnstyledButton
      className={classes.open}
      aria-expanded={opened}
      aria-label={active ? `${name}: ${text}` : undefined}
      onClick={compact ? open : toggle}
    >
      <Text span size="sm" truncate>
        {active ? text : name}
      </Text>
      {!active && <IconChevronDown size={ICON_SIZE.inline} />}
    </UnstyledButton>
  );
  return (
    <div className={classes.pill} data-active={active || undefined}>
      {compact ? (
        <>
          {trigger}
          <BottomSheet opened={opened} onClose={close} size="tall" title={name}>
            <div className={classes.sheet}>{opened && content}</div>
          </BottomSheet>
        </>
      ) : (
        <Popover
          opened={opened}
          onChange={next => {
            if (!next) close();
          }}
          position="bottom-start"
          width={320}
          radius="lg"
          shadow="md"
          trapFocus
          returnFocus
        >
          <Popover.Target>{trigger}</Popover.Target>
          <Popover.Dropdown p="sm" aria-label={name}>
            {content}
          </Popover.Dropdown>
        </Popover>
      )}
      {active && (
        <CloseButton
          size="xs"
          radius="xl"
          variant="transparent"
          c="inherit"
          aria-label={t("searchfilter.chip.remove", { label: name })}
          onClick={() => onChange(groupCleared(group, favoriteRating))}
        />
      )}
    </div>
  );
}

export function SearchFilterBar({ filters, favoriteRating, onChange, onClear, resultCount }: Props) {
  const { t } = useTranslation();
  const [moreOpened, more] = useDisclosure(false);
  const moreCount = countMoreFilters(filters, favoriteRating);
  return (
    <div className={classes.bar} role="group" aria-label={t("searchfilter.title")}>
      {activeScopes(filters).map(scope => (
        <SearchScopePill
          key={scope}
          scope={scope}
          filters={filters}
          onRemove={() => onChange({ [scope]: undefined })}
        />
      ))}
      {FILTER_GROUPS.map(group => (
        <GroupPill key={group} group={group} filters={filters} favoriteRating={favoriteRating} onChange={onChange} />
      ))}
      <div className={classes.pill} data-active={moreCount > 0 || undefined}>
        <UnstyledButton
          className={classes.open}
          aria-label={moreCount > 0 ? `${t("searchfilter.more")}, ${moreCount}` : undefined}
          onClick={more.open}
        >
          <IconAdjustmentsHorizontal size={ICON_SIZE.inline} />
          <Text span size="sm">
            {moreCount > 0 ? `${t("searchfilter.more")} · ${moreCount}` : t("searchfilter.more")}
          </Text>
        </UnstyledButton>
      </div>
      {narrowsSearch(filters) && (
        <Button variant="subtle" size="compact-sm" flex="none" onClick={onClear}>
          {t("searchfilter.clearall")}
        </Button>
      )}
      <SearchMoreDrawer
        opened={moreOpened}
        onClose={more.close}
        filters={filters}
        favoriteRating={favoriteRating}
        onChange={onChange}
        resultCount={resultCount}
      />
    </div>
  );
}
