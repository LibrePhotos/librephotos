import i18n from "../../i18n";
import { toast } from "./toast";

function createTag(name: string) {
  toast.success(i18n.t("toasts.tagcreated", { name }));
}

function renameTag(oldName: string, newName: string) {
  toast.success(i18n.t("toasts.tagrenamed", { oldName, newName }));
}

function deleteTag(name: string) {
  toast.success(i18n.t("toasts.tagdeleted", { name }));
}

function mergeTags(sourceName: string, name: string) {
  toast.success(i18n.t("toasts.tagsmerged", { sourceName, name }));
}

function moveTag(name: string, parentName: string | null) {
  toast.success(
    parentName === null ? i18n.t("toasts.movetagtop", { name }) : i18n.t("toasts.movetag", { name, parentName })
  );
}

function removePhotosFromTag(name: string, count: number, inside: boolean, undo?: () => Promise<unknown>) {
  toast.successCounted(
    `tag-removed-${name}-${String(inside)}`,
    count,
    total =>
      inside
        ? i18n.t("toasts.removedfromtaginside", { name, count: total })
        : i18n.t("toasts.removedfromtag", { name, count: total }),
    { undo }
  );
}

function taggedPhotos(names: string[], count: number) {
  toast.success(i18n.t("toasts.taggedphotos", { tags: names.join(", "), count }));
}

function tagChangeFailed(kind: "add" | "remove", name: string) {
  toast.error(kind === "add" ? i18n.t("toasts.tagaddfailed", { name }) : i18n.t("toasts.tagremovefailed", { name }));
}

function undoIncomplete(names: readonly string[]) {
  toast.warning(i18n.t("toasts.tagundoincomplete", { names: names.join(", "), count: names.length }));
}

export const tags = {
  moveTag,
  taggedPhotos,
  createTag,
  deleteTag,
  mergeTags,
  removePhotosFromTag,
  renameTag,
  tagChangeFailed,
  undoIncomplete,
};
