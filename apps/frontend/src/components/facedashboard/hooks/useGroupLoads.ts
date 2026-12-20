import type { FaceAnalysisMethod } from "@librephotos/api-client";
import { useCallbackRef } from "@mantine/hooks";
import { useMemo, useRef, useState } from "react";
import type { CompletePersonFace, PersonFace } from "../../../api_client/faces/types";
import { notification } from "../../../service/notifications";
import type { FacesTab } from "../facesTab";
import { isSharedName } from "../sharedNameGroups";
import type { FaceActionsState } from "./useFaceActions";
import type { FaceGroupPage } from "./useFaceDataFetching";
import type { SharedNameAnswers } from "./useSharedNames";
import { groupRequestOf } from "./useVirtualizedGrid";
import type { FaceSelection } from "./useVirtualizedGrid";

export type GroupLoad = "select" | "confirm" | "reject" | "name";

export type GroupLoads = Readonly<{
  loadOf: (groupId: number) => GroupLoad | undefined;
  pendingFaceIds: ReadonlySet<number>;
  selectAll: (group: CompletePersonFace) => void;
  confirmAll: (group: CompletePersonFace) => void;
  rejectAll: (group: CompletePersonFace) => void;
  nameAll: (group: CompletePersonFace) => void;
}>;

type Options = Readonly<{
  tab: FacesTab;
  method: FaceAnalysisMethod;
  scope: string;
  faceActions: Pick<FaceActionsState, "pendingFaceIds" | "sendMark" | "sentSince">;
  facesOf: (page: Omit<FaceGroupPage, "page">, faceCount: number) => Promise<PersonFace[]>;
  selectionVersion: number;
  addToSelection: (faces: readonly FaceSelection[], atVersion: number) => void;
  confirmFaces: (faceIds: readonly number[], personName: string) => void;
  sharedNames: SharedNameAnswers;
  groupAnswered: (groupId: number) => void;
}>;

const SHARED_ANSWER = {
  confirm: (names: SharedNameAnswers) => names.accept,
  reject: (names: SharedNameAnswers) => names.reject,
  name: (names: SharedNameAnswers) => names.rename,
};

type Run = { kind: GroupLoad; cancelled: boolean };

const loadedFacesOf = (group: CompletePersonFace) => (group.faces.some(face => face.isTemp) ? null : group.faces);

const keyOf = (scope: string, groupId: number) => JSON.stringify([scope, groupId]);

export function useGroupLoads(options: Options): GroupLoads {
  const [loading, setLoading] = useState<ReadonlyMap<string, GroupLoad>>(() => new Map());
  const busy = useRef(new Map<string, Run>());

  const finish = (key: string, run: Run) => {
    if (busy.current.get(key) !== run) return;
    busy.current.delete(key);
    setLoading(prev => new Map([...prev].filter(([loadKey]) => loadKey !== key)));
  };

  const load = useCallbackRef((group: CompletePersonFace, kind: GroupLoad) => {
    const { tab, method, scope, faceActions, selectionVersion } = options;
    const key = keyOf(scope, group.id);
    const running = busy.current.get(key);
    if (running) {
      if (running.kind === "select" && kind === "select") {
        running.cancelled = true;
        finish(key, running);
      }
      return;
    }
    if (kind !== "select") options.groupAnswered(group.id);
    const answered = new Set(faceActions.pendingFaceIds);
    const mark = faceActions.sendMark();
    const unanswered = (faces: readonly PersonFace[]) => {
      faceActions.sentSince(mark).forEach(id => answered.add(id));
      return faces.filter(face => !answered.has(face.id));
    };
    const done = (faces: readonly PersonFace[]) => {
      const open = unanswered(faces);
      const openIds = open.map(face => face.id);
      if (kind !== "select" && isSharedName(group)) {
        SHARED_ANSWER[kind](options.sharedNames)(group, openIds);
      } else if (kind === "confirm") {
        options.confirmFaces(openIds, group.name);
      } else if (kind === "select") {
        options.addToSelection(
          open.map(face => ({ face_id: face.id, face_url: face.face_url ?? null, group_id: group.id })),
          selectionVersion
        );
      }
    };
    const loaded = loadedFacesOf(group);
    if (loaded) {
      done(loaded);
      return;
    }
    const run: Run = { kind, cancelled: false };
    busy.current.set(key, run);
    setLoading(prev => new Map(prev).set(key, kind));
    void options.facesOf(groupRequestOf(group.id, tab, method), group.faces.length).then(
      faces => {
        if (run.cancelled) return;
        finish(key, run);
        done(faces);
      },
      () => {
        if (run.cancelled) return;
        finish(key, run);
        if (kind === "select") notification.selectAllFailed(group.name);
        else if (kind === "confirm") notification.confirmAllFailed(group.name);
        else notification.sharedNameLoadFailed(group.name);
      }
    );
  });

  const { scope } = options;
  const pendingFaceIds = options.faceActions.pendingFaceIds;
  return useMemo(
    () => ({
      loadOf: groupId => loading.get(keyOf(scope, groupId)),
      pendingFaceIds,
      selectAll: group => load(group, "select"),
      confirmAll: group => load(group, "confirm"),
      rejectAll: group => load(group, "reject"),
      nameAll: group => load(group, "name"),
    }),
    [loading, scope, pendingFaceIds, load]
  );
}
