import { ColorSwatch, Menu } from "@mantine/core";
import {
  IconFlag as Flag,
  IconFlagFilled as FlagFilled,
  IconFlagOff as FlagOff,
  IconFlagX as FlagX,
  IconCircleOff as NoColor,
} from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { useSetPhotosColorLabelMutation, useSetPhotosPickMutation } from "../../api_client/photos/hooks";
import type { PhotoSelection } from "../../api_client/photos/photoSelection";
import { useShowsPhotoLabels } from "../../hooks/useShowsPhotoLabels";
import { ICON_SIZE } from "../../uiConstants";
import { COLOR_LABEL_CHOICES, LABEL_COLOR_NAME, LABEL_COLOR_VALUE, PICK_NAME } from "../../util/photoLabels";
import { MenuSubmenu } from "../common/MenuSubmenu";

type Props = Readonly<{
  disabledReason: string | false;
  selection: () => PhotoSelection;
  onDone: () => void;
}>;

const PICK_ITEMS = [
  { pick: "picked", Icon: FlagFilled },
  { pick: "rejected", Icon: FlagX },
  { pick: "none", Icon: FlagOff },
] as const;

export function SelectionLabelItems({ disabledReason, selection, onDone }: Props) {
  const { t } = useTranslation();
  const setPick = useSetPhotosPickMutation();
  const setColorLabel = useSetPhotosColorLabelMutation();
  const shown = useShowsPhotoLabels();
  if (!shown) return null;
  return (
    <MenuSubmenu label={t("labels.title")} icon={<Flag size={ICON_SIZE.menu} />} reason={disabledReason}>
      {PICK_ITEMS.map(({ pick, Icon }) => (
        <Menu.Item
          key={pick}
          leftSection={<Icon size={ICON_SIZE.menu} />}
          onClick={() => {
            setPick.mutate({ ...selection(), pick });
            onDone();
          }}
        >
          {t(PICK_NAME[pick])}
        </Menu.Item>
      ))}
      <Menu.Divider />
      {COLOR_LABEL_CHOICES.map(label => (
        <Menu.Item
          key={label}
          leftSection={<ColorSwatch color={LABEL_COLOR_VALUE[label]} size={ICON_SIZE.menu} />}
          onClick={() => {
            setColorLabel.mutate({ ...selection(), color_label: label });
            onDone();
          }}
        >
          {t(LABEL_COLOR_NAME[label])}
        </Menu.Item>
      ))}
      <Menu.Item
        leftSection={<NoColor size={ICON_SIZE.menu} />}
        onClick={() => {
          setColorLabel.mutate({ ...selection(), color_label: "none" });
          onDone();
        }}
      >
        {t(LABEL_COLOR_NAME.none)}
      </Menu.Item>
    </MenuSubmenu>
  );
}
