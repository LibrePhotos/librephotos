import type { PhotoEdit, PhotoEditUpdate } from "@librephotos/api-client";
import { toServerEdit, type EditSession } from "@librephotos/photo-editor/state/session";
import { useDisclosure } from "@mantine/hooks";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useDeletePhotoEditMutation, useSavePhotoEditMutation } from "../../../api_client/editing/photoEdits";
import { notification } from "../../../service/notifications";

type Args = Readonly<{
  photoId: string;
  session: EditSession;
  baseVersion: number;
  onSaved: (edit: PhotoEditUpdate) => void;
  onDone: () => void;
}>;

export function useEditorPersistence({ photoId, session, baseVersion, onSaved, onDone }: Args) {
  const { t } = useTranslation();
  const [conflictAsked, conflictDialog] = useDisclosure(false);
  const base = useRef(baseVersion);
  const named = useRef<number | null>(null);
  const pendingAfter = useRef<() => void>(onDone);
  const saveMutation = useSavePhotoEditMutation({
    onMovedOn: stored => {
      named.current = stored;
      conflictDialog.open();
    },
  });
  const deleteMutation = useDeletePhotoEditMutation();
  const [revertAsked, revertDialog] = useDisclosure(false);

  const send = (after: () => void) => {
    const edit = toServerEdit(session);
    pendingAfter.current = after;
    saveMutation.mutate(
      { photoId, edit: { ...edit, base_version: base.current } },
      {
        onSuccess: (saved: PhotoEdit) => {
          base.current = saved.version;
          onSaved(edit);
          notification.success(t("editor.saved"));
          after();
        },
      }
    );
  };

  const save = (after: () => void = onDone) => send(after);

  const overwrite = () => {
    conflictDialog.close();
    if (named.current === null) return;
    base.current = named.current;
    named.current = null;
    send(pendingAfter.current);
  };

  const keepEditing = () => {
    named.current = null;
    conflictDialog.close();
  };

  const revert = () =>
    deleteMutation.mutate(photoId, {
      onSuccess: () => {
        revertDialog.close();
        notification.success(t("editor.reverted"));
        onDone();
      },
    });

  return {
    save,
    saving: saveMutation.isPending,
    revert,
    reverting: deleteMutation.isPending,
    revertAsked,
    askRevert: revertDialog.open,
    cancelRevert: revertDialog.close,
    conflictAsked,
    overwrite,
    keepEditing,
  };
}
