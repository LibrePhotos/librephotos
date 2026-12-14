import { ActionIcon, Group, Indicator, Popover, Stack, Text, UnstyledButton } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconAdjustmentsHorizontal,
  IconAperture,
  IconCalendar,
  IconCamera,
  IconChevronLeft,
  IconChevronRight,
  IconFilter,
  IconMapPin,
  IconPhoto,
  IconUser,
  type TablerIcon,
} from "@tabler/icons-react";
import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { BottomSheet } from "../common/BottomSheet";
import { useCompactToolbar } from "../common/useCompactToolbar";
import { FilterGroupContent, type FilterContentProps } from "./FilterGroupContent";
import {
  countActiveFilters,
  countMoreFilters,
  FILTER_GROUP_LABELS,
  FILTER_GROUPS,
  groupActive,
  type FilterGroup,
} from "./searchFilterGroups";
import classes from "./SearchFilterMenu.module.css";
import { SearchMoreDrawer } from "./SearchMoreDrawer";
import { useFavoriteRating, useSearchNarrowing } from "./useSearchNarrowing";

const GROUP_ICONS: Readonly<Record<FilterGroup, TablerIcon>> = {
  people: IconUser,
  camera: IconCamera,
  lens: IconAperture,
  taken: IconCalendar,
  place: IconMapPin,
  kind: IconPhoto,
};

type RowProps = Readonly<{
  icon: TablerIcon;
  label: string;
  detail?: string;
  current?: boolean;
  active: boolean;
  onClick: () => void;
}>;

function MenuRow({ icon: Icon, label, detail, current = false, active, onClick }: RowProps) {
  return (
    <UnstyledButton className={classes.row} aria-current={current || undefined} onClick={onClick}>
      <Group gap="sm" wrap="nowrap">
        <Icon size={ICON_SIZE.menu} />
        <div className={classes.label}>
          <Text size="sm">{label}</Text>
          {detail && (
            <Text size="xs" c="dimmed" truncate>
              {detail}
            </Text>
          )}
        </div>
        {active && <span className={classes.dot} />}
        <IconChevronRight size={ICON_SIZE.inline} />
      </Group>
    </UnstyledButton>
  );
}

type GroupsProps = Pick<FilterContentProps, "filters" | "favoriteRating"> &
  Readonly<{ group: FilterGroup | undefined; onGroup: (group: FilterGroup) => void; onMore: () => void }>;

function FilterGroups({ filters, favoriteRating, group, onGroup, onMore }: GroupsProps) {
  const { t } = useTranslation();
  return (
    <Stack gap={2}>
      {FILTER_GROUPS.map(id => (
        <MenuRow
          key={id}
          icon={GROUP_ICONS[id]}
          label={t(FILTER_GROUP_LABELS[id])}
          current={id === group}
          active={groupActive(id, filters, favoriteRating)}
          onClick={() => onGroup(id)}
        />
      ))}
      <MenuRow
        icon={IconAdjustmentsHorizontal}
        label={t("searchfilter.more")}
        detail={t("searchfilter.morehint")}
        active={countMoreFilters(filters, favoriteRating) > 0}
        onClick={onMore}
      />
    </Stack>
  );
}

export function SearchFilterMenu() {
  const { t } = useTranslation();
  const compact = useCompactToolbar();
  const { filters, onSearchPage, change } = useSearchNarrowing();
  const favoriteRating = useFavoriteRating();
  const [opened, menu] = useDisclosure(false);
  const [moreOpened, more] = useDisclosure(false);
  const [group, setGroup] = useState<FilterGroup>();
  const button = useRef<HTMLButtonElement>(null);
  const active = countActiveFilters(filters, favoriteRating);
  const shownCount = onSearchPage ? active : 0;

  const open = () => {
    setGroup(compact ? undefined : "people");
    menu.open();
  };
  const closeToButton = () => {
    menu.close();
    button.current?.focus();
  };
  const openMore = () => {
    closeToButton();
    more.open();
  };
  const content = { filters, favoriteRating, onChange: change, onPicked: closeToButton };
  const groups = (
    <FilterGroups
      filters={filters}
      favoriteRating={favoriteRating}
      group={group}
      onGroup={setGroup}
      onMore={openMore}
    />
  );
  const scopeHint = !onSearchPage && active > 0 && (
    <Text size="xs" c="dimmed" px="xs">
      {t("searchfilter.scopehint")}
    </Text>
  );
  const trigger = (
    <ActionIcon
      ref={button}
      variant={shownCount > 0 ? "light" : "subtle"}
      color={shownCount > 0 ? undefined : "gray"}
      radius="xl"
      size={30}
      aria-label={
        shownCount > 0
          ? `${t("searchfilter.button")}, ${t("searchfilter.activecount", { count: shownCount })}`
          : t("searchfilter.button")
      }
      aria-expanded={opened}
      onClick={opened ? menu.close : open}
    >
      <IconFilter size={18} stroke={1.75} />
    </ActionIcon>
  );
  const drawer = (
    <SearchMoreDrawer
      opened={moreOpened}
      onClose={more.close}
      filters={filters}
      favoriteRating={favoriteRating}
      onChange={change}
    />
  );

  if (compact) {
    return (
      <>
        <Indicator size={8} disabled={shownCount === 0}>
          {trigger}
        </Indicator>
        <BottomSheet
          opened={opened}
          onClose={menu.close}
          size="tall"
          title={
            group === undefined ? (
              t("searchfilter.title")
            ) : (
              <UnstyledButton className={classes.back} onClick={() => setGroup(undefined)}>
                <IconChevronLeft size={ICON_SIZE.toolbar} aria-label={t("back")} />
                {t(FILTER_GROUP_LABELS[group])}
              </UnstyledButton>
            )
          }
        >
          <div className={classes.sheet}>
            {scopeHint}
            {group === undefined ? groups : <FilterGroupContent group={group} {...content} />}
          </div>
        </BottomSheet>
        {drawer}
      </>
    );
  }
  return (
    <>
      <Popover
        opened={opened}
        onChange={next => {
          if (!next) menu.close();
        }}
        closeOnEscape={false}
        position="bottom-end"
        width={560}
        radius="lg"
        shadow="md"
        trapFocus
      >
        <Popover.Target>{trigger}</Popover.Target>
        <Popover.Dropdown
          p={0}
          aria-label={t("searchfilter.title")}
          onKeyDown={event => {
            if (event.key === "Escape") closeToButton();
          }}
        >
          <div className={classes.panes}>
            <div className={classes.groups}>
              {groups}
              {scopeHint}
            </div>
            <div className={classes.values}>{group && <FilterGroupContent group={group} {...content} />}</div>
          </div>
        </Popover.Dropdown>
      </Popover>
      {drawer}
    </>
  );
}
