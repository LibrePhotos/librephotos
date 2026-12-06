import type { TFunction } from "i18next";
import { z } from "zod";

const MIN_PASSWORD_LENGTH = 3;

export function makePassword(t: TFunction) {
  return z.string().min(MIN_PASSWORD_LENGTH, { error: t("setup.password_short", { count: MIN_PASSWORD_LENGTH }) });
}

export function makeSetupNameSchema(t: TFunction, needsPassword: boolean) {
  return z.object({
    name: z
      .string()
      .trim()
      .min(1, { error: t("setup.name_missing") }),
    password: needsPassword ? makePassword(t) : z.string(),
  });
}
