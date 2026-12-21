import type { TagListEntry } from "@librephotos/api-client";
import type { TFunction } from "i18next";

export function tagMeta(t: TFunction, tag: Pick<TagListEntry, "photo_count" | "total_photo_count" | "child_count">) {
  const photos = tag.total_photo_count ?? tag.photo_count;
  const count = t("numberofphotos", { count: photos, number: photos });
  if (tag.child_count === 0) return count;
  return `${count} · ${t("tagalbum.showingtags", { count: tag.child_count, number: tag.child_count })}`;
}
