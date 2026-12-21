import { endpoints, NamedPerson } from "@librephotos/api-client";
import type { AcceptedNameSuggestion, NameSuggestionListRequest } from "@librephotos/api-client";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { recordRecentlyTaggedPerson } from "../../../util/recentlyTaggedPeople";
import { apiClient } from "../../api";
import { ApiError } from "../../apiError";
import { reportSaveFailure } from "../../mutationErrors";
import { applyFaceEdits } from "../faceListCache";
import { useRestoreFaceLabelsMutation } from "./useRestoreFaceLabelsMutation";

type SuggestedFaces = Readonly<{ suggestionId: number; name: string; faceIds: readonly number[] }>;

type RejectSharedName = SuggestedFaces & Readonly<{ view: NameSuggestionListRequest; onUndone?: () => void }>;

type AcceptSharedName = RejectSharedName & Readonly<{ newName?: string; personId?: number }>;

const viewOf = ({ method, minConfidence }: NameSuggestionListRequest) => ({ analysisMethod: method, minConfidence });

export function nameTakenBy(error: unknown): NamedPerson | null {
  if (!(error instanceof ApiError) || error.status !== 409 || error.serverCode !== "name_taken") return null;
  const { body } = error;
  if (typeof body !== "object" || body === null || !("errors" in body) || !Array.isArray(body.errors)) return null;
  const entry: unknown = body.errors[0];
  const existing = typeof entry === "object" && entry !== null && "existing_person" in entry && entry.existing_person;
  return NamedPerson.safeParse(existing).data ?? null;
}

function reportAnswerFailure(queryClient: QueryClient, error: unknown, { name, faceIds }: SuggestedFaces) {
  if (error instanceof ApiError && error.status === 404) {
    notification.sharedNameGone(name);
    applyFaceEdits(queryClient, faceIds);
    return;
  }
  reportSaveFailure(error);
}

export const useAcceptSharedNameMutation = () => {
  const queryClient = useQueryClient();
  const { mutateAsync: restoreLabels } = useRestoreFaceLabelsMutation();
  const undoOf = ({ previous, person }: AcceptedNameSuggestion, onUndone?: () => void) =>
    previous.length > 0 ? () => restoreLabels({ previous, labelledAs: person.id }).then(() => onUndone?.()) : undefined;
  return useMutation({
    mutationFn: ({ suggestionId, name, faceIds, newName, personId, view }: AcceptSharedName) =>
      endpoints.acceptNameSuggestion(apiClient, suggestionId, {
        faceIds,
        ...(personId === undefined ? { name: newName ?? name } : { personId }),
        ...viewOf(view),
      }),
    onSuccess: (data, { faceIds, onUndone }) => {
      const asked = new Set(faceIds);
      const twins = data.face_ids.filter(id => !asked.has(id)).length;
      notification.addFacesToPerson(data.person.name, data.face_ids.length - twins, undoOf(data, onUndone), twins);
      recordRecentlyTaggedPerson(data.person.id);
      applyFaceEdits(queryClient, [...faceIds, ...data.face_ids]);
    },
    onError: (error, faces) => {
      if (nameTakenBy(error) === null) reportAnswerFailure(queryClient, error, faces);
    },
  });
};

const useRestoreSharedNameMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ suggestionId, faceIds }: SuggestedFaces) =>
      endpoints.restoreNameSuggestion(apiClient, suggestionId, faceIds),
    onSuccess: data => {
      notification.restoreFaceLabels(data.face_ids.length);
      applyFaceEdits(queryClient, data.face_ids);
    },
    onError: (error, faces) => reportAnswerFailure(queryClient, error, faces),
  });
};

export const useRejectSharedNameMutation = () => {
  const queryClient = useQueryClient();
  const { mutateAsync: restore } = useRestoreSharedNameMutation();
  return useMutation({
    mutationFn: ({ suggestionId, faceIds, view }: RejectSharedName) =>
      endpoints.rejectNameSuggestion(apiClient, suggestionId, { faceIds, ...viewOf(view) }),
    onSuccess: (data, { suggestionId, name, faceIds, onUndone }) => {
      const rejected = data.face_ids;
      notification.rejectSharedName(name, rejected.length, () =>
        restore({ suggestionId, name, faceIds: rejected }).then(() => onUndone?.())
      );
      applyFaceEdits(queryClient, [...faceIds, ...rejected]);
    },
    onError: (error, faces) => reportAnswerFailure(queryClient, error, faces),
  });
};
