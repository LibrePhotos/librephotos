import { Menu } from "@mantine/core";
import { IconMovie } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";
import type { Selected } from "../photolist/photoListSelection";
import { useSelectionNewMovie } from "./useSelectionNewMovie";

export function SelectionNewMovieItem({ selected }: Readonly<{ selected: Selected }>) {
  const { t } = useTranslation();
  const { reason, onClick } = useSelectionNewMovie(selected);
  return (
    <DisabledReason reason={reason} position="left">
      <Menu.Item leftSection={<IconMovie size={ICON_SIZE.menu} />} onClick={onClick}>
        {t("movies.new")}
      </Menu.Item>
    </DisabledReason>
  );
}
