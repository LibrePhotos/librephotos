import type { TFunction } from "i18next";
import { z } from "zod";
import { makePassword } from "../setup/SetupNameStep.schema";

export function makeLetOthersInSchema(t: TFunction, needsPassword: boolean) {
  return z.object({ password: needsPassword ? makePassword(t) : z.string() });
}
