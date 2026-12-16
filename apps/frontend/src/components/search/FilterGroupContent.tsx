import { UNKNOWN_PERSON_NAME, type MediaType, type MetadataValueField } from "@librephotos/api-client";
import { Avatar, Divider, Stack, Switch } from "@mantine/core";
import { IconBookmarkOff, IconMap, IconMapPin, IconMapPinOff, IconStar } from "@tabler/icons-react";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useFetchPeopleAlbumsQuery, useFetchPlacesAlbumsQuery } from "../../api_client/albums/hooks";
import { useMetadataValuesQuery } from "../../api_client/search/hooks";
import { FAVORITE_COLOR, ICON_SIZE } from "../../uiConstants";
import { useListFailure } from "../common/useListFailure";
import { MEDIA_TYPE_OPTIONS } from "../photolist/mediaTypeOptions";
import { faceSource } from "./faceSource";
import { FilterValueList, type FilterValue } from "./FilterValueList";
import { KIND_LABELS } from "./kindLabels";
import { MAX_PEOPLE, type SearchPageFilters } from "./searchFilter";
import { FILTER_GROUP_LABELS, type FilterGroup } from "./searchFilterGroups";
import { TakenFilter } from "./TakenFilter";

export type FilterContentProps = Readonly<{
  filters: SearchPageFilters;
  favoriteRating: number | undefined;
  onChange: (patch: SearchPageFilters) => void;
  onPicked: () => void;
}>;

function usePick({ onChange, onPicked }: FilterContentProps) {
  return (patch: SearchPageFilters) => () => {
    onChange(patch);
    onPicked();
  };
}

function PeopleContent(props: FilterContentProps) {
  const { t } = useTranslation();
  const pick = usePick(props);
  const query = useFetchPeopleAlbumsQuery();
  const picked = useMemo(() => props.filters.person ?? [], [props.filters.person]);
  const people = useMemo(
    () =>
      (query.data ?? [])
        .filter(person => person.name !== UNKNOWN_PERSON_NAME)
        .filter(person => !person.hidden || picked.includes(Number(person.id)))
        .sort((a, b) => b.face_count - a.face_count),
    [query.data, picked]
  );
  const toggled = (id: number): number[] | undefined => {
    const next = picked.includes(id) ? picked.filter(other => other !== id) : [...picked, id];
    return next.length > 0 ? next.slice(-MAX_PEOPLE) : undefined;
  };
  return (
    <FilterValueList
      label={t(FILTER_GROUP_LABELS.people)}
      hint={picked.length > 0 ? t("searchfilter.people.hint") : undefined}
      searchable
      loading={query.isLoading}
      failure={useListFailure(query)}
      nothingFound={t("searchfilter.people.nothingfound")}
      values={people.map(person => ({
        id: person.id,
        label: person.name,
        active: picked.includes(Number(person.id)),
        count: person.face_count,
        countLabel: t("searchfilter.people.facecount", { count: person.face_count }),
        picture: <Avatar src={faceSource(person)} alt="" radius="xl" size={28} />,
        onPick: pick({ person: toggled(Number(person.id)) }),
      }))}
    />
  );
}

function MetadataContent({ field, ...props }: FilterContentProps & Readonly<{ field: MetadataValueField }>) {
  const { t } = useTranslation();
  const pick = usePick(props);
  const query = useMetadataValuesQuery(field);
  const current = props.filters[field];
  const rows = query.data ?? [];
  const known = current === undefined || query.data === undefined || rows.some(row => row.value === current);
  const values = known ? rows : [{ value: current, count: 0 }, ...rows];
  return (
    <FilterValueList
      label={t(FILTER_GROUP_LABELS[field === "lens" ? "lens" : "camera"])}
      searchable
      loading={query.isLoading}
      failure={useListFailure(query)}
      values={values.map(({ value, count }) => ({
        id: value,
        label: value,
        active: value === current,
        count,
        countLabel: t("numberofphotos", { count, number: count }),
        onPick: pick({ [field]: value === current ? undefined : value }),
      }))}
    />
  );
}

function PlaceContent(props: FilterContentProps) {
  const { t } = useTranslation();
  const pick = usePick(props);
  const query = useFetchPlacesAlbumsQuery();
  const { place, has_location: hasLocation } = props.filters;
  const places = useMemo(
    () => (query.data ?? []).filter(row => row.photo_count > 0).sort((a, b) => b.photo_count - a.photo_count),
    [query.data]
  );
  return (
    <Stack gap={4}>
      <FilterValueList
        label={t("searchfilter.section.location")}
        values={[
          {
            id: "with",
            label: t("searchfilter.location.with"),
            active: hasLocation === true,
            picture: <IconMapPin size={ICON_SIZE.menu} />,
            onPick: pick({ has_location: hasLocation === true ? undefined : true }),
          },
          {
            id: "without",
            label: t("searchfilter.location.without"),
            active: hasLocation === false,
            picture: <IconMapPinOff size={ICON_SIZE.menu} />,
            onPick: pick({ has_location: hasLocation === false ? undefined : false, place: undefined }),
          },
        ]}
      />
      <Divider />
      <FilterValueList
        label={t("sidemenu.places")}
        searchable
        loading={query.isLoading}
        failure={useListFailure(query)}
        values={places.map(row => ({
          id: String(row.id),
          label: row.title,
          active: row.id === place,
          count: row.photo_count,
          countLabel: t("numberofphotos", { count: row.photo_count, number: row.photo_count }),
          picture: <IconMap size={ICON_SIZE.menu} />,
          onPick: pick({ place: row.id === place ? undefined : row.id, has_location: undefined }),
        }))}
      />
    </Stack>
  );
}

function TakenContent({ filters, onChange }: FilterContentProps) {
  const { t } = useTranslation();
  const labelId = React.useId();
  return (
    <Stack gap="sm">
      <span id={labelId} hidden>
        {t(FILTER_GROUP_LABELS.taken)}
      </span>
      <TakenFilter
        after={filters.taken_after}
        before={filters.taken_before}
        onChange={(after, before) => onChange({ taken_after: after, taken_before: before, no_timestamp: undefined })}
        labelId={labelId}
      />
      <Switch
        label={t("searchfilter.taken.without")}
        checked={filters.no_timestamp === true}
        onChange={event =>
          onChange(
            event.currentTarget.checked
              ? { no_timestamp: true, taken_after: undefined, taken_before: undefined }
              : { no_timestamp: undefined }
          )
        }
      />
    </Stack>
  );
}

const KIND_MEDIA = ["photos", "videos", "screenshots", "documents"] as const satisfies readonly MediaType[];

function KindContent(props: FilterContentProps) {
  const { t } = useTranslation();
  const pick = usePick(props);
  const { media, rating_min: rating, no_album: noAlbum } = props.filters;
  const { favoriteRating } = props;
  const values: FilterValue[] = KIND_MEDIA.map(value => {
    const { icon: Icon, color } = MEDIA_TYPE_OPTIONS[value];
    return {
      id: value,
      label: t(KIND_LABELS[value]),
      active: media === value,
      picture: <Icon size={ICON_SIZE.menu} color={color} />,
      onPick: pick({ media: media === value ? undefined : value }),
    };
  });
  if (favoriteRating !== undefined) {
    const active = rating === favoriteRating;
    values.push({
      id: "favorites",
      label: t(KIND_LABELS.favorites),
      active,
      picture: <IconStar size={ICON_SIZE.menu} color={FAVORITE_COLOR} />,
      onPick: pick({ rating_min: active ? undefined : favoriteRating }),
    });
  }
  values.push({
    id: "no_album",
    label: t(KIND_LABELS.no_album),
    active: noAlbum === true,
    picture: <IconBookmarkOff size={ICON_SIZE.menu} />,
    onPick: pick({ no_album: noAlbum ? undefined : true }),
  });
  return <FilterValueList label={t(FILTER_GROUP_LABELS.kind)} values={values} />;
}

export function FilterGroupContent({ group, ...props }: FilterContentProps & Readonly<{ group: FilterGroup }>) {
  switch (group) {
    case "people":
      return <PeopleContent {...props} />;
    case "camera":
    case "lens":
      return <MetadataContent key={group} field={group} {...props} />;
    case "taken":
      return <TakenContent {...props} />;
    case "place":
      return <PlaceContent {...props} />;
    case "kind":
      return <KindContent {...props} />;
  }
}
