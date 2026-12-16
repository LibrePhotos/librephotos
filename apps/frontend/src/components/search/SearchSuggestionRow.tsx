import { Avatar, Combobox, Group, Text } from "@mantine/core";
import { IconAlbum, IconHistory, IconMap, IconPhoto, IconRefresh, IconSearch, IconTag } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { serverAddress } from "../../api_client/urls";
import { useThingLabel } from "../../hooks/useThingLabel";
import { i18nResolvedLanguage } from "../../i18n";
import { SearchOptionType, type SearchOption } from "../../service/useSearch";
import { formatCount } from "../../util/formatCount";
import { MediaThumbnail } from "../common/MediaThumbnail";
import { displayLabel } from "./exploreLists";
import classes from "./HeaderSearch.module.css";
import type { Suggestion } from "./useSearchSuggestions";

const PICTURE_SIZE = 28;

const OPTION_ICONS = {
  [SearchOptionType.EXAMPLE]: IconPhoto,
  [SearchOptionType.PLACE_ALBUM]: IconMap,
  [SearchOptionType.THING_ALBUM]: IconTag,
  [SearchOptionType.USER_ALBUM]: IconAlbum,
} as const;

function OptionPicture({ option }: Readonly<{ option: SearchOption }>) {
  const { type, thumbnail } = option;
  if (type === SearchOptionType.PEOPLE) {
    return (
      <Avatar src={thumbnail ? `${serverAddress}${thumbnail}` : undefined} alt="" size={PICTURE_SIZE} radius="xl" />
    );
  }
  if (thumbnail) return <MediaThumbnail imageHash={thumbnail} size={PICTURE_SIZE} radius="sm" />;
  const Icon = OPTION_ICONS[type];
  return <Icon size={20} stroke={1.5} />;
}

const ROW_ICONS = { search: IconSearch, recent: IconHistory, retry: IconRefresh } as const;

function SuggestionPicture({ suggestion }: Readonly<{ suggestion: Suggestion }>) {
  if (suggestion.kind === "option") return <OptionPicture option={suggestion.option} />;
  const Icon = ROW_ICONS[suggestion.kind];
  return <Icon size={20} stroke={1.5} />;
}

function SuggestionCount({ option }: Readonly<{ option: SearchOption }>) {
  const { t } = useTranslation();
  const { count } = option;
  if (count === undefined) return null;
  const spoken =
    option.type === SearchOptionType.PEOPLE
      ? t("searchfilter.people.facecount", { count })
      : t("numberofphotos", { count, number: count });
  return (
    <Text size="xs" c="dimmed" aria-label={spoken}>
      {formatCount(count, i18nResolvedLanguage())}
    </Text>
  );
}

type Props = Readonly<{ suggestion: Suggestion; text: string }>;

export function SearchSuggestionRow({ suggestion, text }: Props) {
  const { t } = useTranslation();
  const thingLabel = useThingLabel();
  const label = () => {
    switch (suggestion.kind) {
      case "search":
        return t("spotlight.searchFor", { query: text.trim() });
      case "retry":
        return t("spotlight.suggestionsFailed");
      case "recent":
        return suggestion.term;
      case "option": {
        const { type, value } = suggestion.option;
        return type === SearchOptionType.THING_ALBUM ? displayLabel(thingLabel(value)) : value;
      }
    }
  };
  return (
    <Combobox.Option
      value={suggestion.id}
      id={`header-search-${encodeURIComponent(suggestion.id)}`}
      className={classes.option}
    >
      <Group gap="sm" wrap="nowrap">
        <span className={classes.picture}>
          <SuggestionPicture suggestion={suggestion} />
        </span>
        <Text size="sm" flex={1} truncate>
          {label()}
        </Text>
        {suggestion.kind === "option" && <SuggestionCount option={suggestion.option} />}
      </Group>
    </Combobox.Option>
  );
}
