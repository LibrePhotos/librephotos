import type { PigPhoto } from "@librephotos/api-client";
import { Menu } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconBook } from "@tabler/icons-react";
import React, { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../hooks/useAuth";
import { ICON_SIZE } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";
import { bookPhotos, bookRefusal } from "./bookSources";
import { NewPhotoBookModal } from "./NewPhotoBookModal";

export type AlbumNewPhotoBook = Readonly<{ item: ReactNode; dialog: ReactNode }>;

export function useAlbumNewPhotoBook(title: string, photos: readonly PigPhoto[], albumId: string): AlbumNewPhotoBook {
  const { t } = useTranslation();
  const { userId } = useAuth();
  const [opened, dialog] = useDisclosure(false);
  const own = useMemo(() => bookPhotos(photos, userId), [photos, userId]);
  const reason = bookRefusal(false, own.length, t);
  const source = useMemo(() => ({ name: title, photos: own, albumId }), [title, own, albumId]);
  return {
    item: (
      <DisabledReason reason={reason} position="left">
        <Menu.Item leftSection={<IconBook size={ICON_SIZE.menu} />} onClick={() => reason === false && dialog.open()}>
          {t("photoBooks.make")}
        </Menu.Item>
      </DisabledReason>
    ),
    dialog: <NewPhotoBookModal opened={opened} onClose={dialog.close} source={source} />,
  };
}
