import type { TFunction } from "i18next";
import type { FaceAnswers } from "./faceActionRules";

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
