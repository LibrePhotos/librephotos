import type { FaceAnalysisMethod } from "@librephotos/api-client";
import { useCallbackRef } from "@mantine/hooks";
import { useMemo, useRef, useState } from "react";
import type { CompletePersonFace, PersonFace } from "../../../api_client/faces/types";
import { notification } from "../../../service/notifications";
import type { FacesTab } from "../facesTab";
import type { FaceActionsState } from "./useFaceActions";
import type { FaceGroupPage } from "./useFaceDataFetching";
import { groupRequestOf } from "./useVirtualizedGrid";
import type { FaceSelection } from "./useVirtualizedGrid";

export type GroupLoad = "select" | "confirm";

export type GroupLoads = Readonly<{
  loading: ReadonlyMap<number, GroupLoad>;
  pendingFaceIds: ReadonlySet<number>;
  selectAll: (group: CompletePersonFace) => void;
  confirmAll: (group: CompletePersonFace) => void;
}>;

type Options = Readonly<{
  tab: FacesTab;
  method: FaceAnalysisMethod;
  scope: string;
  faceActions: Pick<FaceActionsState, "pendingFaceIds" | "sendMark" | "sentSince">;
  facesOf: (page: Omit<FaceGroupPage, "page">, faceCount: number) => Promise<PersonFace[]>;
  addToSelection: (faces: readonly FaceSelection[], scope: string) => void;
  confirmFaces: (faceIds: readonly number[], personName: string) => void;
}>;

const loadedFacesOf = (group: CompletePersonFace) => (group.faces.some(face => face.isTemp) ? null : group.faces);

export function useGroupLoads(options: Options): GroupLoads {
  const [loading, setLoading] = useState<ReadonlyMap<number, GroupLoad>>(() => new Map());
  const busy = useRef(new Set<number>());

  const finish = (groupId: number) => {
    busy.current.delete(groupId);
    setLoading(prev => new Map([...prev].filter(([id]) => id !== groupId)));
  };

  const load = useCallbackRef((group: CompletePersonFace, kind: GroupLoad) => {
    if (busy.current.has(group.id)) return;
    const { tab, method, scope, faceActions } = options;
    const answered = new Set(faceActions.pendingFaceIds);
    const mark = faceActions.sendMark();
    const unanswered = (faces: readonly PersonFace[]) => {
      faceActions.sentSince(mark).forEach(id => answered.add(id));
      return faces.filter(face => !answered.has(face.id));
    };
    const done = (faces: readonly PersonFace[]) => {
      const open = unanswered(faces);
      if (kind === "confirm") {
        options.confirmFaces(
          open.map(face => face.id),
          group.name
        );
      } else {
        options.addToSelection(
          open.map(face => ({ face_id: face.id, face_url: face.face_url ?? null, group_id: group.id })),
          scope
        );
      }
    };
    const loaded = loadedFacesOf(group);
    if (loaded) {
      done(loaded);
      return;
    }
    busy.current.add(group.id);
    setLoading(prev => new Map(prev).set(group.id, kind));
    void options.facesOf(groupRequestOf(group.id, tab, method), group.faces.length).then(
      faces => {
        finish(group.id);
        done(faces);
      },
      () => {
        finish(group.id);
        if (kind === "confirm") notification.confirmAllFailed(group.name);
        else notification.selectAllFailed(group.name);
      }
    );
  });

  const pendingFaceIds = options.faceActions.pendingFaceIds;
  return useMemo(
    () => ({
      loading,
      pendingFaceIds,
      selectAll: group => load(group, "select"),
      confirmAll: group => load(group, "confirm"),
    }),
    [loading, pendingFaceIds, load]
  );
}
