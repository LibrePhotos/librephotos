import { ActionIcon, Menu } from "@mantine/core";
import { IconAlbum as Album, IconPlus as Plus, IconTag as Tag } from "@tabler/icons-react";
import React, { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE, TOOLBAR_ACTION_SIZE } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";
import { menuShortcut } from "../common/menuShortcut";

type Props = Readonly<{
  /** Why the menu is off: nothing is selected. Empty while there is a selection. */
  reason: string | false;
  /** What is selected, e.g. "5 selected" or "All 120 selected". */
  selection: string;
  onAddToAlbum: () => void;
  onAddTags: () => void;
  newMovie?: ReactNode;
  newPhotoBook?: ReactNode;
}>;

/** The selection toolbar's "+": add the selected photos to an album or give them tags. */
export function AddToMenu({ reason, selection, onAddToAlbum, onAddTags, newMovie, newPhotoBook }: Props) {
  const { t } = useTranslation();
  return (
    <Menu width={220} position="bottom-end">
      {/* Outside Menu.Target, so its click handler replaces the one that opens the menu (#2621). */}
      <DisabledReason reason={reason}>
        <Menu.Target>
          <ActionIcon variant="subtle" color="gray" size={TOOLBAR_ACTION_SIZE} aria-label={t("selectionactions.addto")}>
            <Plus size={ICON_SIZE.toolbar} />
          </ActionIcon>
        </Menu.Target>
      </DisabledReason>

      <Menu.Dropdown>
        <Menu.Label>
          {t("selectionactions.labelwithselection", { label: t("selectionactions.addtoheading"), selection })}
        </Menu.Label>

        <Menu.Item leftSection={<Album size={ICON_SIZE.menu} />} onClick={() => !reason && onAddToAlbum()}>
          {t("selectionactions.album")}
        </Menu.Item>

        {/* No reason here: this menu only opens with a selection (its button says why without one). */}
        <Menu.Item
          leftSection={<Tag size={ICON_SIZE.menu} />}
          {...menuShortcut("T")}
          onClick={() => !reason && onAddTags()}
        >
          {t("selectionactions.tag")}
        </Menu.Item>

        {(newMovie || newPhotoBook) && (
          <>
            <Menu.Divider />
            {newMovie}
            {newPhotoBook}
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}
