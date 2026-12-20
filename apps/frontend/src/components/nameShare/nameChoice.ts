import type { NameShare, NameShareChoice } from "@librephotos/api-client";
import type { TFunction } from "i18next";
import { z } from "zod";

const WhoseNames = z.enum(["everyone", "groups"]);

export function makeShareNamesSchema(t: TFunction) {
  return z
    .object({
      recipientId: z.string().min(1, { error: t("nameSharing.chooseUser") }),
      whose: WhoseNames,
      groupIds: z.string().array(),
    })
    .refine(values => values.whose === "everyone" || values.groupIds.length > 0, {
      error: t("nameSharing.chooseGroup"),
      path: ["groupIds"],
    });
}

export type ShareNamesValues = z.infer<ReturnType<typeof makeShareNamesSchema>>;

export function isWhoseNames(value: string): value is ShareNamesValues["whose"] {
  return WhoseNames.safeParse(value).success;
}

export function valuesOf(share: NameShare | undefined, recipientId: string): ShareNamesValues {
  return {
    recipientId,
    whose: share && !share.everyone ? "groups" : "everyone",
    groupIds: (share?.groups ?? []).map(group => String(group.id)),
  };
}

export function choiceOf({ whose, groupIds }: ShareNamesValues): NameShareChoice {
  return whose === "everyone"
    ? { everyone: true, group_ids: [] }
    : { everyone: false, group_ids: groupIds.map(Number) };
}
