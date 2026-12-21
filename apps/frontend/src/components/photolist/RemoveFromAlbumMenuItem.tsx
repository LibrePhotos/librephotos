import { Button, Menu } from "@mantine/core";
import { IconFileMinus as FileMinus } from "@tabler/icons-react";
import type { TFunction } from "i18next";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE, TOOLBAR_CONTROL_HEIGHT } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";

type RemoveFromAlbumMenuItemProps = Readonly<{
  hasSelection: boolean;
  selectAllMode: boolean;
  albumLocked: boolean;
  onRemove: () => void;
}>;

/** "Remove photos" in a user album's selection menu, saying why it is off when it is (#2237). */
function removeFromAlbumReason(
  t: TFunction,
  { hasSelection, selectAllMode, albumLocked }: Omit<RemoveFromAlbumMenuItemProps, "onRemove">
): string | undefined {
  if (selectAllMode) return t("selectionactions.removephotosselectall");
  if (albumLocked) return t("useralbum.lockedCannotRemove");
  return hasSelection ? undefined : t("selectionactions.selectphotosfirst");
}

export function RemoveFromAlbumMenuItem({
  hasSelection,
  selectAllMode,
  albumLocked,
  onRemove,
}: RemoveFromAlbumMenuItemProps) {
  const { t } = useTranslation();
  const reason = removeFromAlbumReason(t, { hasSelection, selectAllMode, albumLocked });

  return (
    <DisabledReason reason={reason} position="left">
      <Menu.Item leftSection={<FileMinus size={ICON_SIZE.menu} />} onClick={onRemove}>
        {t("selectionactions.removephotos")}
      </Menu.Item>
    </DisabledReason>
  );
}

export function RemoveFromAlbumButton({ onRemove, ...state }: RemoveFromAlbumMenuItemProps) {
  const { t } = useTranslation();
  return (
    <DisabledReason reason={removeFromAlbumReason(t, state)} position="bottom">
      <Button
        variant="default"
        h={TOOLBAR_CONTROL_HEIGHT}
        leftSection={<FileMinus size={ICON_SIZE.toolbar} stroke={1.75} />}
        onClick={onRemove}
      >
        {t("selectionactions.removefromalbum")}
      </Button>
    </DisabledReason>
  );
}
