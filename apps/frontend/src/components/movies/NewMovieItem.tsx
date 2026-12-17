import type { Photo } from "@librephotos/api-client";
import { Menu } from "@mantine/core";
import { IconMovie } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";
import { useNewMovie } from "./useNewMovie";

export function NewMovieItem({ photo }: Readonly<{ photo: Photo }>) {
  const { t } = useTranslation();
  const newMovie = useNewMovie();
  return (
    <DisabledReason reason={newMovie.pending && t("movies.starting")} position="left">
      <Menu.Item
        leftSection={<IconMovie size={ICON_SIZE.menu} />}
        onClick={() => !newMovie.pending && newMovie.start([{ id: photo.id, date: photo.exif_timestamp }])}
      >
        {t("movies.new")}
      </Menu.Item>
    </DisabledReason>
  );
}
