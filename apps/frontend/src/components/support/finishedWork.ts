import type { ProcessingStageKey, ProcessingStatus } from "@librephotos/api-client";
import type { ParseKeys, TFunction } from "i18next";
import { listWords } from "../../util/listWords";

const FOUND = [
  ["face_detection", "support.thankyou.found.people"],
  ["places", "support.thankyou.found.places"],
  ["things", "support.thankyou.found.things"],
  ["text", "support.thankyou.found.text"],
] as const satisfies readonly (readonly [ProcessingStageKey, ParseKeys])[];

export function finishedWork({ stages, photo_count }: ProcessingStatus, t: TFunction, language: string): string {
  const isDone = (key: ProcessingStageKey) => stages.some(stage => stage.key === key && stage.remaining < photo_count);
  const found = FOUND.filter(([key]) => isDone(key)).map(([, label]) => t(label));
  return [
    t("support.thankyou.read"),
    found.length > 0 && t("support.thankyou.lookedfor", { list: listWords(found, language) }),
    isDone("captions") && t("support.thankyou.captions"),
  ]
    .filter(Boolean)
    .join(" ");
}
