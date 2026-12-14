import { Box, Divider, Stack, Switch, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../common/DisabledReason";
import type { TimelineFilter } from "./timelineFilter";

type Props = Readonly<{
  filter: TimelineFilter;
  onChange: (change: (filter: TimelineFilter) => TimelineFilter) => void;
}>;

export function TimelineShowsSection({ filter, onChange }: Props) {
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
        </Stack>
      </Box>
      <Divider my={4} />
    </>
  );
}
