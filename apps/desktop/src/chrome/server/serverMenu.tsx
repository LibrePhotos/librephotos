import { IconArchive, IconArchiveOff, IconDownload, IconEye, IconEyeOff, IconPhotoSearch, IconShare } from "@tabler/icons-react";
import { useCallback, useState, type ReactNode } from "react";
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
      saved => saved && notify(`Saved ${name}`),
      (err: unknown) => notify(`Download failed: ${errorText(err)}`, "error"),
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
  if (serverOnly) items.push({ icon: IconDownload, label: "Download", onSelect: download });
  if (owner) {
    items.push({ icon: IconShare, label: "Share link", onSelect: () => setSharing({ file, photoId: photo.id }) });
    items.push({
      icon: IconPhotoSearch,
      label: "Find similar photos",
      onSelect: () => {
        findSimilar(file, photo.id).then(
          refs => {
            if (refs.length === 0) notify("No similar photos found");
            else onOpen(serverSource(`Similar to ${name}`, refs, 0, accountOf(file)));
          },
          (err: unknown) => notify(`Couldn't find similar photos: ${errorText(err)}`, "error"),
        );
      },
    });
    const hidden = photo.hidden;
    items.push({
      icon: hidden ? IconEye : IconEyeOff,
      label: hidden ? "Unhide photo" : "Hide photo",
      onSelect: () => {
        setServerHidden(file, !hidden).then(
          () => notify(hidden ? "1 photo is no longer hidden" : "Hid 1 photo"),
          (err: unknown) => notify(`Couldn't change hidden photos: ${errorText(err)}`, "error"),
        );
      },
    });
    const archived = photo.archived ?? false;
    items.push({
      icon: archived ? IconArchiveOff : IconArchive,
      label: archived ? "Unarchive photo" : "Archive photo",
      onSelect: () => {
        setServerArchived(file, !archived).then(
          () =>
            notify(
              archived
                ? "1 photo is back on your timeline."
                : "1 photo archived. It is off your timeline and Memories, and still in albums and search.",
            ),
          (err: unknown) => notify(`Couldn't update the archive: ${errorText(err)}`, "error"),
        );
      },
    });
  }
  const dialogs = sharing ? (
    <ShareLinkDialog file={sharing.file} photoId={sharing.photoId} onClose={closeShare} onDownload={serverOnly ? download : null} />
  ) : null;
  return { items, dialogs };
}
