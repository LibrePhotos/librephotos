import { ApiError, useDeleteMovieMusicMutation, useUploadMovieMusicMutation } from "@librephotos/api-client";
import { useTranslation } from "react-i18next";
import { toast } from "../../../service/notifications/toast";
import { setMusic } from "../document/operations";
import { useEditor } from "../editor/EditorContext";

export const MUSIC_ACCEPT = "audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus";

export function useMusicFile() {
  const { t } = useTranslation();
  const editor = useEditor();
  const upload = useUploadMovieMusicMutation(editor.movieId);
  const remove = useDeleteMovieMusicMutation(editor.movieId);
  const choose = (file: File) => {
    upload.mutate(
      { file, name: file.name },
      {
        onSuccess: movie => {
          editor.musicChanged(movie.music_file);
          editor.commands.change(document => setMusic(document, document.music ?? {}), { kind: "music" });
        },
        onError: error => {
          const code = error instanceof ApiError ? error.serverCode : null;
          toast.error(code === "not_audio" ? t("movieEditor.notAudio") : t("movieEditor.musicFailed"));
        },
      }
    );
  };
  const drop = () => {
    editor.commands.change(document => setMusic(document, null), { kind: "none" });
    remove.mutate(undefined, { onSuccess: () => editor.musicChanged(null) });
  };
  return { choose, drop, uploading: upload.isPending };
}
