import type { FaceAnalysisMethod, Photo } from "@librephotos/api-client";
import React, { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CompletePersonFace } from "../../../api_client/faces/types";
import { uniqBy } from "../../../util/helpers";
import type { LightboxExtras, LightboxItem } from "../../lightbox/lightbox.types";
import type { FaceActionHandlers } from "../faceActionRules";
import { answersFor } from "../faceActionRules";
import { FaceAnswerBar } from "../FaceAnswerBar";
import type { FaceAnswer } from "../FaceAnswerBar";
import { faceItemId, faceLightboxItems, isFaceItem, nextFaceItem, placeInGroup } from "../faceLightboxItems";
import type { FaceItem } from "../faceLightboxItems";
import type { FacesTab } from "../facesTab";
import { groupName } from "../groupName";
import type { FaceGroupPage } from "./useFaceDataFetching";
import { pageRequestOf } from "./useVirtualizedGrid";

const PAGE_LOOKAHEAD = 3;

type Options = Readonly<{
  tab: FacesTab;
  method: FaceAnalysisMethod;
  scope: string;
  groups: readonly CompletePersonFace[];
  pendingFaceIds: ReadonlySet<number>;
  actions: FaceActionHandlers;
  requestPages: (pages: FaceGroupPage[]) => void;
  focusFace: (faceId: number) => void;
}>;

type Shown = Readonly<{ id: string; scope: string }>;

type Outcome = "answered" | "naming" | "unavailable";

function answerFace(actions: FaceActionHandlers, tab: FacesTab, item: FaceItem, answer: FaceAnswer): Outcome {
  const answers = answersFor(tab, item.group);
  switch (answer) {
    case "confirm":
      if (answers.confirmAs === null) return "unavailable";
      actions.confirm(item.face, answers.confirmAs);
      return answers.asksFirst ? "naming" : "answered";
    case "reject":
      if (answers.reject === null) return "unavailable";
      actions.rejectMatch(item.face);
      return "answered";
    case "name":
      actions.labelAs(item.face);
      return "naming";
    case "restore":
      actions.restore(item.face);
      return "answered";
  }
}

export function useFaceLightbox({
  tab,
  method,
  scope,
  groups,
  pendingFaceIds,
  actions,
  requestPages,
  focusFace,
}: Options) {
  const { t } = useTranslation();
  const [shown, setShown] = useState<Shown | null>(null);
  const shownId = shown?.scope === scope ? shown.id : null;
  const items = useMemo(() => faceLightboxItems(groups), [groups]);
  const liveIds = useMemo(() => new Set(items.filter(item => !item.isTemp).map(item => item.id)), [items]);

  const show = useCallback((faceId: number) => setShown({ id: faceItemId(faceId), scope }), [scope]);

  const onImageChange = useCallback((id: string) => setShown({ id, scope }), [scope]);

  const close = useCallback(() => {
    const item = items.find(candidate => candidate.id === shownId);
    setShown(null);
    requestPages([]);
    if (item && !item.isTemp) {
      const faceId = item.face.id;
      window.requestAnimationFrame(() => focusFace(faceId));
    }
  }, [items, shownId, focusFace, requestPages]);

  const onAnswer = useCallback(
    (item: FaceItem, answer: FaceAnswer) => {
      if (item.id !== shownId) return;
      const next = nextFaceItem(items, item.id, pendingFaceIds);
      const outcome = answerFace(actions, tab, item, answer);
      if (outcome === "unavailable") return;
      if (outcome === "answered" && next) {
        setShown({ id: next.id, scope });
        return;
      }
      setShown(null);
      requestPages([]);
    },
    [shownId, items, pendingFaceIds, actions, tab, scope, requestPages]
  );

  const extrasOf = useCallback(
    (item: LightboxItem, photo: Photo | null | undefined): LightboxExtras | null => {
      if (!isFaceItem(item) || item.isTemp) return null;
      const answerable = liveIds.has(item.id) && !pendingFaceIds.has(item.face.id);
      const region = photo?.people.find(person => person.face_id === item.face.id)?.location ?? null;
      return {
        region,
        regionSeconds: item.face.video_time ?? null,
        footer: <FaceAnswerBar key={item.id} item={item} tab={tab} answerable={answerable} onAnswer={onAnswer} />,
        group: { name: groupName(t, item.group), ...placeInGroup(item) },
      };
    },
    [liveIds, pendingFaceIds, tab, onAnswer, t]
  );

  const onChangedIndex = useCallback(
    (index?: number) => {
      if (index === undefined) return;
      const near = items.slice(Math.max(0, index - PAGE_LOOKAHEAD), index + PAGE_LOOKAHEAD + 1);
      const pages = near.flatMap(item => (item.isTemp ? (pageRequestOf(item.face, tab, method) ?? []) : []));
      if (pages.length > 0) requestPages(uniqBy(pages, page => `${page.page} ${page.person}`));
    },
    [items, tab, method, requestPages]
  );

  return { shownId, items, show, close, onAnswer, extrasOf, onImageChange, onChangedIndex };
}
