import { CloseButton, Text } from "@mantine/core";
import type { ParseKeys } from "i18next";
import React from "react";
import { useTranslation } from "react-i18next";
import {
  useFetchAutoAlbumsQuery,
  useFetchThingsAlbumsQuery,
  useFetchUserAlbumsQuery,
  useUserPlacesQuery,
} from "../../api_client/albums/hooks";
import { useFetchPhotoDetailsQuery } from "../../api_client/photos/hooks";
import { useFetchTagsQuery } from "../../api_client/tags/hooks";
import { useThingLabel } from "../../hooks/useThingLabel";
import { MediaThumbnail } from "../common/MediaThumbnail";
import { displayLabel } from "./exploreLists";
import type { SearchPageFilters } from "./searchFilter";
import classes from "./SearchFilterBar.module.css";
import type { ScopeKey } from "./searchFilterGroups";

const SCOPE_LABELS = {
  similar_to: "searchfilter.chip.similar",
  album: "searchfilter.scope.album",
  event: "searchfilter.scope.event",
  thing: "searchfilter.scope.thing",
  tag: "searchfilter.scope.tag",
  user_place: "searchfilter.scope.place",
  folder: "searchfilter.scope.folder",
} as const satisfies Record<ScopeKey, ParseKeys>;

type NameProps = Readonly<{ id: number }>;
type Named = Readonly<{ id: number; title: string }>;

const titleOf = (rows: readonly Named[] | undefined, id: number) => rows?.find(row => row.id === id)?.title;

const AlbumName = ({ id }: NameProps) => titleOf(useFetchUserAlbumsQuery().data, id);
const EventName = ({ id }: NameProps) => titleOf(useFetchAutoAlbumsQuery().data, id);
const TagName = ({ id }: NameProps) => useFetchTagsQuery().data?.find(tag => tag.id === id)?.name;
const PlaceName = ({ id }: NameProps) => useUserPlacesQuery().data?.find(place => place.id === id)?.name;

function ThingName({ id }: NameProps) {
  const thingLabel = useThingLabel();
  const title = titleOf(useFetchThingsAlbumsQuery().data, id);
  return title === undefined ? undefined : displayLabel(thingLabel(title));
}

function SimilarPhoto({ id }: Readonly<{ id: string }>) {
  const { data: photo } = useFetchPhotoDetailsQuery(id, false);
  if (!photo) return null;
  return <MediaThumbnail imageHash={photo.image_hash} video={photo.video} size={20} radius="sm" />;
}

function ScopeName({ scope, filters }: Readonly<{ scope: ScopeKey; filters: SearchPageFilters }>) {
  switch (scope) {
    case "similar_to":
      return filters.similar_to && <SimilarPhoto id={filters.similar_to} />;
    case "folder":
      return filters.folder?.split(/[\\/]/).findLast(Boolean);
    case "album":
      return filters.album && <AlbumName id={filters.album} />;
    case "event":
      return filters.event && <EventName id={filters.event} />;
    case "thing":
      return filters.thing && <ThingName id={filters.thing} />;
    case "tag":
      return filters.tag && <TagName id={filters.tag} />;
    case "user_place":
      return filters.user_place && <PlaceName id={filters.user_place} />;
  }
}

type Props = Readonly<{ scope: ScopeKey; filters: SearchPageFilters; onRemove: () => void }>;

export function SearchScopePill({ scope, filters, onRemove }: Props) {
  const { t } = useTranslation();
  const label = t(SCOPE_LABELS[scope]);
  return (
    <div className={classes.pill} data-active>
      <Text component="div" size="sm" truncate className={classes.open}>
        {scope === "similar_to" ? label : `${label}:`} <ScopeName scope={scope} filters={filters} />
      </Text>
      <CloseButton
        size="xs"
        radius="xl"
        variant="transparent"
        c="inherit"
        aria-label={t("searchfilter.chip.remove", { label })}
        onClick={onRemove}
      />
    </div>
  );
}
