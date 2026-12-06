import type { TFunction } from "i18next";
import type { CompletePersonFace } from "../../api_client/faces/types";
import { answersFor, isNamedPerson } from "./faceActionRules";
import type { FaceAnswers } from "./faceActionRules";
import type { FacesTab } from "./facesTab";

export type AnswerLabels = Readonly<{
  confirm: string | null;
  reject: string | null;
  restore: string | null;
}>;

export function answerLabels(t: TFunction, answers: FaceAnswers): AnswerLabels {
  return {
    confirm: answers.confirmAs === null ? null : t("facesdashboard.confirmface", { name: answers.confirmAs }),
    reject: rejectLabel(t, answers),
    restore: answers.restore ? t("facesdashboard.restoreface") : null,
  };
}

function rejectLabel(t: TFunction, answers: FaceAnswers): string | null {
  switch (answers.reject) {
    case "person":
      return t("facesdashboard.notperson", { name: answers.personName });
    case "cluster":
      return t("facesdashboard.movetogroup", { group: t("settings.unknown") });
    case null:
      return null;
  }
}

export function answerQuestion(t: TFunction, tab: FacesTab, group: CompletePersonFace): string {
  const named = isNamedPerson(group);
  if (tab === "deleted")
    return named ? t("facesdashboard.restoreto", { name: group.name }) : t("facesdashboard.restorethis");
  const answers = answersFor(tab, group);
  if (answers.confirmAs !== null) return t("facesdashboard.isthis", { name: answers.confirmAs });
  if (named) return t("facesdashboard.isthisreally", { name: group.name });
  return t("facesdashboard.whoisthis");
}
