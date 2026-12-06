import type { TFunction } from "i18next";
import { z } from "zod";

export function makeMissingEmailSchema(t: TFunction) {
  return z.object({
    email: z.email(t("emailsettings.missing.erroraddress")),
    currentPassword: z.string(),
  });
}
