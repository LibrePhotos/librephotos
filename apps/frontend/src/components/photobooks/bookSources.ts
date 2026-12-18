import { Media, PHOTO_BOOK_MAX_PHOTO_IDS, type PigPhoto } from "@librephotos/api-client";
import type { TFunction } from "i18next";

export type BookSource = Readonly<{ name: string | null; photos: readonly PigPhoto[]; albumId?: string }>;

export function bookPhotos(items: readonly PigPhoto[], userId: number | null): PigPhoto[] {
  return items.filter(
    item => !item.isTemp && item.type !== Media.VIDEO && (item.owner === undefined || item.owner.id === userId)
  );
}

export function bookRefusal(everything: boolean, count: number, t: TFunction): string | false {
  if (everything) return t("photoBooks.pickOneByOne");
  if (count === 0) return t("photoBooks.onlyOwn");
  if (count > PHOTO_BOOK_MAX_PHOTO_IDS) return t("photoBooks.tooMany", { count: PHOTO_BOOK_MAX_PHOTO_IDS });
  return false;
}
