import type { ParseKeys } from "i18next";
import { ApiError } from "../api_client/api";
import i18n from "../i18n";
import { notification } from "../service/notifications";
import { folderProblemText } from "./folderProblem";

export function savingProblem(error: ApiError): string | null {
  if (error.serverCode === "password_first") return i18n.t("devices.password_first");
  if (error.serverCode === "not_confirmed") return i18n.t("ownwindow.cancelled");
  if (error.serverCode === "cannot_ask") return i18n.t("ownwindow.unavailable");
  if (error.serverCode === "already_asking") return i18n.t("ownwindow.busy");
  return folderProblemText(i18n.t, error.serverCode) ?? error.serverMessage;
}

const ACCOUNT_PROBLEM_KEYS: Partial<Record<string, ParseKeys>> = {
  unique: "modaluseredit.errorusernameexists",
  further_folders_first: "modaluseredit.errorfurtherfolders",
};

function accountProblem(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const key = ACCOUNT_PROBLEM_KEYS[error.serverCode ?? ""];
  return (key ? i18n.t(key) : savingProblem(error)) ?? undefined;
}

/**
 * Report a failed user save.
 *
 * Only `serverMessage` is safe to show: a 500 or a 401 makes the API client raise
 * its own toast and throw an internal English string, so those fall back to the
 * translated generic message and a 401 stays silent entirely.
 */
export function reportUserSaveError(error: unknown) {
  if (error instanceof ApiError && error.status === 401) {
    return;
  }
  notification.updateUserError(accountProblem(error));
}

/** Report a rejected sign-up; same rules as `reportUserSaveError`. */
export function reportSignupError(error: unknown) {
  if (error instanceof ApiError && error.status === 401) {
    return;
  }
  notification.signupError(accountProblem(error));
}
