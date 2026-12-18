import { Menu } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconBook } from "@tabler/icons-react";
import React, { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../hooks/useAuth";
import { ICON_SIZE } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";
import { pickedPhotos, type Selected } from "../photolist/photoListSelection";
import { bookPhotos, bookRefusal, type BookSource } from "./bookSources";
import { NewPhotoBookModal } from "./NewPhotoBookModal";

export type SelectionNewPhotoBook = Readonly<{ item: ReactNode; dialog: ReactNode }>;

export function useSelectionNewPhotoBook(selected: Selected): SelectionNewPhotoBook {
  const { t } = useTranslation();
  const { userId } = useAuth();
  const [opened, dialog] = useDisclosure(false);
  const [source, setSource] = useState<BookSource | null>(null);
  const own = bookPhotos(pickedPhotos(selected), userId);
  const reason = bookRefusal(selected.kind === "all", own.length, t);
  const onClick = () => {
    if (reason !== false) return;
    setSource({ name: null, photos: own });
    dialog.open();
  };
  return {
    item: (
      <DisabledReason reason={reason} position="left">
        <Menu.Item leftSection={<IconBook size={ICON_SIZE.menu} />} onClick={onClick}>
          {t("photoBooks.new")}
        </Menu.Item>
      </DisabledReason>
    ),
    dialog: source && <NewPhotoBookModal opened={opened} onClose={dialog.close} source={source} />,
  };
}
