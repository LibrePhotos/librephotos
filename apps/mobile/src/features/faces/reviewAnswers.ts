import type { TFunction } from "i18next";
import type { PersonFace } from "@librephotos/api-client";
import { answersFor, isNamedPerson, type FaceAnswers, type FaceGroup, type FaceTab } from "./faceTabs";

export type ReviewAnswer = "confirm" | "reject" | "name" | "restore" | "skip";

export const SWIPE_DISTANCE = 96;

export function swipeAnswer(dx: number, answers: FaceAnswers): ReviewAnswer | null {
  if (dx >= SWIPE_DISTANCE) {
    if (answers.confirmAs !== null) return "confirm";
    return answers.restore ? "restore" : "skip";
  }
  if (dx <= -SWIPE_DISTANCE) return answers.reject !== null ? "reject" : "skip";
  return null;
}

export function reviewQuestion(t: TFunction, tab: FaceTab, group: FaceGroup | null): string {
  const named = group !== null && isNamedPerson(group);
  if (tab === "deleted") return named ? t("faces.restoreTo", { name: group.name }) : t("faces.restoreThis");
  const answers = answersFor(tab, group);
  if (answers.confirmAs !== null) return t("faces.isThis", { name: answers.confirmAs });
  if (named) return t("faces.isThisReally", { name: group.name });
  return t("faces.whoIsThis");
}

export function rejectLabel(t: TFunction, answers: FaceAnswers, group: FaceGroup | null): string | null {
  if (answers.reject === "person" && group) return t("faces.notPerson", { name: group.name });
  if (answers.reject === "cluster") return t("faces.moveToUnknown");
  return null;
}

export type QueuedFace<F extends { id: number } = PersonFace> = { face: F; group: FaceGroup | null };

export function withNewFaces<F extends { id: number }>(
  queue: readonly QueuedFace<F>[],
  faces: readonly F[],
  group: FaceGroup | null
): readonly QueuedFace<F>[] {
  const known = new Set(queue.map((queued) => queued.face.id));
  const added = faces.filter((face) => !known.has(face.id)).map((face) => ({ face, group }));
  return added.length === 0 ? queue : [...queue, ...added];
}
