import i18n from "../../i18n";
import { toast } from "./toast";

function createTag(name: string) {
  toast.success(i18n.t("toasts.createtag", { name }), { title: i18n.t("toasts.createtagtitle") });
}

function renameTag(oldName: string, newName: string) {
  toast.success(i18n.t("toasts.renametag", { oldName, newName }), { title: i18n.t("toasts.renametagtitle") });
}

function deleteTag(name: string) {
  toast.success(i18n.t("toasts.deletetag", { name }), { title: i18n.t("toasts.deletetagtitle") });
}

function mergeTags(sourceName: string, name: string) {
  toast.success(i18n.t("toasts.mergetags", { sourceName, name }), { title: i18n.t("toasts.mergetagstitle") });
}

function moveTag(name: string, parentName: string | null) {
  toast.success(
    parentName === null ? i18n.t("toasts.movetagtop", { name }) : i18n.t("toasts.movetag", { name, parentName })
  );
}

function removePhotosFromTag(name: string, count: number, undo?: () => Promise<unknown>) {
  toast.successCounted(
    `tag-removed-${name}`,
    count,
    total => i18n.t("toasts.removefromtag", { name, count: total, numberOfPhotos: total }),
    { undo }
  );
}

function taggedPhotos(names: string[], count: number) {
  toast.success(i18n.t("toasts.taggedphotos", { tags: names.join(", "), count }));
}

export const tags = {
  moveTag,
  taggedPhotos,
  createTag,
  deleteTag,
  mergeTags,
  removePhotosFromTag,
  renameTag,
};
