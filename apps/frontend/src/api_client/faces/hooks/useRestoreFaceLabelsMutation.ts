import { endpoints } from "@librephotos/api-client";
import type { FaceLabels } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import { applyFaceEdits } from "../faceListCache";

type RestoreFaceLabelsRequest = Readonly<{ previous: readonly FaceLabels[]; labelledAs: number | null }>;

const restoreFaceLabels = ({ previous, labelledAs }: RestoreFaceLabelsRequest) =>
  endpoints.restoreFaceLabels(apiClient, previous, labelledAs);

/** The Undo of a labelling: the faces get back the people they had, suggestions included (#127). */
export const useRestoreFaceLabelsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: restoreFaceLabels,
    onSuccess: (data, { previous }) => {
      const restored = data.restored_ids.length;
      if (restored > 0) notification.restoreFaceLabels(restored);
      if (previous.length > restored) notification.keepNewerFaceLabels(previous.length - restored);
      applyFaceEdits(queryClient, data.restored_ids);
    },
  });
};
