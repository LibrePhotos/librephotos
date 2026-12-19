import { endpoints, movieKeys, useApiClient, useDeleteMovieMusicMutation } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { mutationErrorMeta } from "../../../api_client/mutationErrors";
import { toast } from "../../../service/notifications/toast";
import { setMusic } from "../document/operations";
import { useEditor } from "../editor/EditorContext";
import { musicErrorText } from "./musicErrors";

export const MUSIC_ACCEPT = "audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus";

function useUploadMusic(movieId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: mutationErrorMeta({ reportsErrors: true }),
    mutationFn: (file: File) => endpoints.uploadMovieMusic(client, movieId, file, file.name),
    onSuccess: movie => queryClient.setQueryData(movieKeys.detail(movie.id), movie),
  });
}

export function useMusicFile() {
  const { t } = useTranslation();
  const editor = useEditor();
  const upload = useUploadMusic(editor.movieId);
  const remove = useDeleteMovieMusicMutation(editor.movieId);
  const choose = (file: File) => {
    upload.mutate(file, {
      onSuccess: movie => {
        editor.musicChanged(movie.music_file);
        editor.commands.change(document => setMusic(document, document.music ?? {}), { kind: "music" });
      },
      onError: error => toast.error(t(musicErrorText(error))),
    });
  };
  const drop = () => {
    editor.commands.change(document => setMusic(document, null), { kind: "none" });
    remove.mutate(undefined, { onSuccess: () => editor.musicChanged(null) });
  };
  return { choose, drop, uploading: upload.isPending };
}
