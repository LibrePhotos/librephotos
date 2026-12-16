import type { ColorLabel, Pick } from "@librephotos/api-client";
import { ActionIcon, ColorSwatch, Menu, Tooltip } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconFlag as Flag,
  IconFlagFilled as FlagFilled,
  IconFlagOff as FlagOff,
  IconFlagX as FlagX,
  IconCircleOff as NoColor,
} from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import {
  COLOR_LABEL_CHOICES,
  COLOR_LABEL_KEYS,
  keyLabel,
  LABEL_COLOR_NAME,
  LABEL_COLOR_VALUE,
  labelColorValue,
  PICK_KEYS,
  PICK_NAME,
  PICKS,
} from "../../util/photoLabels";
import { menuShortcut } from "../common/menuShortcut";
import { TOOLBAR_BUTTON, TOOLBAR_ICON_SIZE } from "./LightboxToolbarButton";
import type { PhotoActions } from "./usePhotoActions";

const PICK_ICONS: Readonly<Record<Pick, typeof Flag>> = {
  picked: FlagFilled,
  rejected: FlagX,
  none: FlagOff,
};

function FlagSymbol({ pick, colorLabel }: Readonly<{ pick: Pick; colorLabel: ColorLabel }>) {
  const Icon = pick === "none" ? Flag : PICK_ICONS[pick];
  return <Icon size={TOOLBAR_ICON_SIZE} color={labelColorValue(colorLabel)} />;
}

export function LightboxLabels({ actions }: Readonly<{ actions: PhotoActions }>) {
  const { t } = useTranslation();
  const [opened, { open, close }] = useDisclosure(false);
  const { colorLabel, pick, toggleColorLabel, setPick } = actions;
  const label = t("labels.title");
  return (
    <Menu
      position="bottom-end"
      withinPortal={false}
      width={220}
      opened={opened}
      onChange={next => (next ? open() : close())}
    >
      <Menu.Target>
        <Tooltip label={label} position="bottom" withArrow disabled={opened}>
          <ActionIcon {...TOOLBAR_BUTTON} aria-label={label} data-pick={pick} data-color-label={colorLabel}>
            <FlagSymbol pick={pick} colorLabel={colorLabel} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        {PICKS.map(value => {
          const Icon = PICK_ICONS[value];
          return (
            <Menu.Item
              key={value}
              leftSection={<Icon size={ICON_SIZE.menu} />}
              {...menuShortcut(keyLabel(PICK_KEYS[value]))}
              aria-checked={pick === value}
              role="menuitemradio"
              onClick={() => setPick(value)}
            >
              {t(PICK_NAME[value])}
            </Menu.Item>
          );
        })}
        <Menu.Divider />
        {COLOR_LABEL_CHOICES.map(value => {
          const key = COLOR_LABEL_KEYS[value];
          return (
            <Menu.Item
              key={value}
              leftSection={<ColorSwatch color={LABEL_COLOR_VALUE[value]} size={ICON_SIZE.menu} />}
              {...(key ? menuShortcut(key) : {})}
              aria-checked={colorLabel === value}
              role="menuitemradio"
              onClick={() => toggleColorLabel(value)}
            >
              {t(LABEL_COLOR_NAME[value])}
            </Menu.Item>
          );
        })}
        <Menu.Item
          leftSection={<NoColor size={ICON_SIZE.menu} />}
          aria-checked={colorLabel === "none"}
          role="menuitemradio"
          onClick={() => toggleColorLabel("none")}
        >
          {t(LABEL_COLOR_NAME.none)}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
