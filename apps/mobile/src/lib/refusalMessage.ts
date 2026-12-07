import type { TFunction } from "i18next";
import type { ReplayToast } from "@/sync/outbox/replay";

export function refusalMessage(toast: Pick<ReplayToast, "kind" | "message" | "code">, t: TFunction): string {
  if (toast.kind === "person_rename" && toast.code === "unique") return t("mutations.personNameTaken");
  return toast.message;
}
