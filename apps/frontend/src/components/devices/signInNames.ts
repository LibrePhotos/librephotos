import type { User } from "@librephotos/api-client";
import type { TFunction } from "i18next";
import { userDisplayName } from "../common/UserAvatar";

export function signInNames(t: TFunction, user: User): string {
  const name = userDisplayName(user);
  return name.toLowerCase() === user.username
    ? t("setup.sign_in_name", { name })
    : t("setup.sign_in_names", { name, username: user.username });
}
