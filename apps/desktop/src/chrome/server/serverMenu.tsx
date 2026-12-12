import { IconArchive, IconArchiveOff, IconDownload, IconEye, IconEyeOff, IconPhotoSearch, IconShare } from "@tabler/icons-react";
import { useCallback, useState, type ReactNode } from "react";
import { t } from "../../i18n";
import { errorText } from "../../lib/infoCache";
import type { MenuItem } from "../../ui/Menu";
import { downloadOriginal } from "../../viewer/download";
import { accountOf, findSimilar, ownsPhoto, setServerArchived, setServerHidden } from "../../viewer/serverActions";
import { serverPhotoName, useAccountMatches, useServerPhoto } from "../../viewer/serverPhoto";
import { serverSource, type ServerEntry, type ViewerSource } from "../../viewer/source";
import type { Notify } from "../Overlays";
import { ShareLinkDialog } from "./ShareLinkDialog";

export type ServerMenu = { items: MenuItem[]; dialogs: ReactNode };

export function useDownload(file: ServerEntry | null, name: string, notify: Notify): () => void {
  return useCallback(() => {
    if (!file) return;
    downloadOriginal(file, name).then(
      saved => saved && notify(t("serverMenu.saved", { name })),
      (err: unknown) => notify(t("serverMenu.downloadFailed", { error: errorText(err) }), "error"),
    );
  }, [file, name, notify]);
}

export function useServerMenu(
  file: ServerEntry | null,
  serverOnly: boolean,
  notify: Notify,
  onOpen: (source: ViewerSource) => void,
): ServerMenu {
  const state = useServerPhoto(file);
  const matches = useAccountMatches(file);
  const [sharing, setSharing] = useState<{ file: ServerEntry; photoId: string } | null>(null);
  const closeShare = useCallback(() => setSharing(null), []);
  const photo = state.status === "ready" ? state.data.photo : null;
  const name = photo && file ? serverPhotoName(photo, file.name) : "";
  const download = useDownload(file, name, notify);
  if (!file || !photo || !matches) {
    return { items: [], dialogs: null };
  }
  const owner = ownsPhoto(file, photo);
  const items: MenuItem[] = [];
  if (serverOnly) items.push({ icon: IconDownload, label: t("lightbox.download.photo"), onSelect: download });
  if (owner) {
    items.push({ icon: IconShare, label: t("sharing.photoLink"), onSelect: () => setSharing({ file, photoId: photo.id }) });
    items.push({
      icon: IconPhotoSearch,
      label: t("lightbox.toolbar.findSimilar"),
      onSelect: () => {
        findSimilar(file, photo.id).then(
          refs => {
            if (refs.length === 0) notify(t("serverMenu.noSimilar"));
            else onOpen(serverSource(t("serverMenu.similarTo", { name }), refs, 0, accountOf(file)));
          },
          (err: unknown) => notify(t("serverMenu.similarFailed", { error: errorText(err) }), "error"),
        );
      },
    });
  }
  if (owner && serverOnly) {
    const hidden = photo.hidden;
    items.push({
      icon: hidden ? IconEye : IconEyeOff,
      label: hidden ? t("lightbox.toolbar.showPhoto") : t("lightbox.toolbar.hidePhoto"),
      onSelect: () => {
        setServerHidden(file, !hidden).then(
          () => notify(hidden ? t("toasts.unhidephoto", { count: 1 }) : t("toasts.hidephoto", { count: 1 })),
          (err: unknown) => notify(t("serverMenu.hideFailed", { error: errorText(err) }), "error"),
        );
      },
    });
    const archived = photo.archived ?? false;
    items.push({
      icon: archived ? IconArchiveOff : IconArchive,
      label: archived ? t("lightbox.toolbar.unarchivePhoto") : t("lightbox.toolbar.archivePhoto"),
      onSelect: () => {
        setServerArchived(file, !archived).then(
          () => notify(archived ? t("toasts.unarchivephoto", { count: 1 }) : t("toasts.archivephoto", { count: 1 })),
          (err: unknown) => notify(t("serverMenu.archiveFailed", { error: errorText(err) }), "error"),
        );
      },
    });
  }
  const dialogs = sharing ? (
    <ShareLinkDialog file={sharing.file} photoId={sharing.photoId} onClose={closeShare} onDownload={serverOnly ? download : null} />
  ) : null;
  return { items, dialogs };
}
