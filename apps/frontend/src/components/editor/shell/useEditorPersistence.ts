import type { PhotoEdit, PhotoEditUpdate } from "@librephotos/api-client";
import { useDisclosure } from "@mantine/hooks";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  editMovedOnVersion,
  useDeletePhotoEditMutation,
  useSavePhotoEditMutation,
} from "../../../api_client/editing/photoEdits";
import { reportSaveFailure } from "../../../api_client/mutationErrors";
import { notification } from "../../../service/notifications";
import { toServerEdit, type EditSession } from "../state/session";

type Args = Readonly<{
  photoId: string;
  session: EditSession;
  baseVersion: number;
  onSaved: (edit: PhotoEditUpdate) => void;
  onDone: () => void;
}>;

export function useEditorPersistence({ photoId, session, baseVersion, onSaved, onDone }: Args) {
  const { t } = useTranslation();
  const saveMutation = useSavePhotoEditMutation({ reportsErrors: true });
  const deleteMutation = useDeletePhotoEditMutation();
  const [revertAsked, revertDialog] = useDisclosure(false);
  const [conflictAsked, conflictDialog] = useDisclosure(false);
  const base = useRef(baseVersion);
  const afterConflict = useRef<() => void>(onDone);

  const send = (after: () => void) => {
    const edit = toServerEdit(session);
    saveMutation.mutate(
      { photoId, edit: { ...edit, base_version: base.current } },
      {
        onSuccess: (saved: PhotoEdit) => {
          base.current = saved.version;
          onSaved(edit);
          notification.success(t("editor.saved"));
          after();
        },
        onError: error => {
          const stored = editMovedOnVersion(error);
          if (stored === null) {
            reportSaveFailure(error);
            return;
          }
          base.current = stored;
          afterConflict.current = after;
          conflictDialog.open();
        },
      }
    );
  };

  const save = (after: () => void = onDone) => send(after);

  const overwrite = () => {
    conflictDialog.close();
    send(afterConflict.current);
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
    keepEditing: conflictDialog.close,
  };
}
