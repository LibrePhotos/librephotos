import type { TFunction } from "i18next";
import { z } from "zod";
import { makePersonGroupNameSchema } from "../album/PersonGroupNameForm.schema";

export function makeNewGroupSchema(t: TFunction, existingNames: Iterable<string>) {
  return makePersonGroupNameSchema(t, existingNames).extend({
    personIds: z
      .string()
      .array()
      .min(1, { error: t("nameSharing.choosePerson") }),
  });
}
