import { Box, CheckIcon, ColorSwatch, Divider, Group, Stack, Switch, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { COLOR_LABEL_CHOICES, LABEL_COLOR_NAME, LABEL_COLOR_VALUE } from "../../util/photoLabels";
import { DisabledReason } from "../common/DisabledReason";
import type { TimelineFilter } from "./timelineFilter";

type Props = Readonly<{
  filter: TimelineFilter;
  onChange: (change: (filter: TimelineFilter) => TimelineFilter) => void;
  showsLabels?: boolean;
}>;

function LabelFilter({ filter, onChange }: Props) {
  const { t } = useTranslation();
  const picksOnly = filter.pick === "picked";
  return (
    <>
      <Switch
        size="sm"
        label={t("timelineshows.picksonly")}
        checked={picksOnly}
        onChange={event => {
          const pick = event.currentTarget.checked ? "picked" : undefined;
          onChange(current => ({ ...current, pick }));
        }}
      />
      {!picksOnly && (
        <Switch
          size="sm"
          label={t("timelineshows.rejected")}
          checked={filter.pick !== "not_rejected"}
          onChange={event => {
            const pick = event.currentTarget.checked ? undefined : "not_rejected";
            onChange(current => ({ ...current, pick }));
          }}
        />
      )}
      <Group gap={6} role="group" aria-label={t("timelineshows.colorlabel")}>
        {COLOR_LABEL_CHOICES.map(label => {
          const chosen = filter.color_label === label;
          return (
            <ColorSwatch
              key={label}
              component="button"
              type="button"
              size={20}
              color={LABEL_COLOR_VALUE[label]}
              aria-label={t(LABEL_COLOR_NAME[label])}
              aria-pressed={chosen}
              onClick={() => onChange(current => ({ ...current, color_label: chosen ? undefined : label }))}
            >
              {chosen && <CheckIcon size={10} />}
            </ColorSwatch>
          );
        })}
      </Group>
    </>
  );
}

export function TimelineShowsSection({ filter, onChange, showsLabels = false }: Props) {
  const { t } = useTranslation();
  const photos = filter.media !== "videos";
  const videos = filter.media !== "photos";
  const last = t("timelineshows.last");
  const setMedia = (shows: { photos: boolean; videos: boolean }) => {
    if (!shows.photos && !shows.videos) return;
    const media = shows.photos && shows.videos ? "all" : shows.photos ? "photos" : "videos";
    onChange(current => ({ ...current, media }));
  };
  return (
    <>
      <Text size="xs" fw={500} c="dimmed" px="xs" pt="xs">
        {t("timelineshows.title")}
      </Text>
      <Box p="xs">
        <Stack gap="xs" role="group" aria-label={t("timelineshows.title")}>
          <DisabledReason reason={photos && !videos && last}>
            <Switch
              size="sm"
              label={t("sidemenu.photos")}
              checked={photos}
              onChange={() => setMedia({ photos: !photos, videos })}
            />
          </DisabledReason>
          <DisabledReason reason={videos && !photos && last}>
            <Switch
              size="sm"
              label={t("sidemenu.videos")}
              checked={videos}
              onChange={() => setMedia({ photos, videos: !videos })}
            />
          </DisabledReason>
          <Switch
            size="sm"
            label={t("sidemenu.screenshots")}
            checked={!filter.hide_screenshots}
            onChange={event => {
              const hide = !event.currentTarget.checked;
              onChange(current => ({ ...current, hide_screenshots: hide }));
            }}
          />
          <Switch
            size="sm"
            label={t("sidemenu.documents")}
            checked={!filter.hide_documents}
            onChange={event => {
              const hide = !event.currentTarget.checked;
              onChange(current => ({ ...current, hide_documents: hide }));
            }}
          />
          {filter.favorites && (
            <Switch
              size="sm"
              label={t("timelineshows.favorites")}
              checked
              onChange={() => onChange(current => ({ ...current, favorites: false }))}
            />
          )}
          {showsLabels && <LabelFilter filter={filter} onChange={onChange} />}
        </Stack>
      </Box>
      <Divider my={4} />
    </>
  );
}
