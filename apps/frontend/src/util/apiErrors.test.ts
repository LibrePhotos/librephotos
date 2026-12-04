import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api_client/apiError";
import i18n from "../i18n";
import { reportSignupError, reportUserSaveError } from "./apiErrors";

const shown = vi.hoisted(() => ({ update: vi.fn<(m?: string) => void>(), signup: vi.fn<(m?: string) => void>() }));

vi.mock("../service/notifications", () => ({
  notification: { updateUserError: shown.update, signupError: shown.signup },
}));

const refused = (code: string, detail: string) => new ApiError(detail, 400, detail, "", { errors: [{ code, detail }] });

beforeAll(async () => {
  await i18n.changeLanguage("en");
});
beforeEach(() => vi.clearAllMocks());

describe("a refused account change", () => {
  it.each([
    ["unique", "modaluseredit.errorusernameexists"],
    ["further_folders_first", "modaluseredit.errorfurtherfolders"],
  ] as const)("says what %s means in the language of the interface", (code, key) => {
    reportUserSaveError(refused(code, "An English sentence."));
    reportSignupError(refused(code, "An English sentence."));
    expect(shown.update).toHaveBeenCalledWith(i18n.t(key));
    expect(shown.signup).toHaveBeenCalledWith(i18n.t(key));
  });

  it("shows the server's own words for a code without a text", () => {
    reportUserSaveError(refused("invalid", "Enter a valid email address."));
    expect(shown.update).toHaveBeenCalledWith("Enter a valid email address.");
  });

  it("stays silent when the session is over", () => {
    reportUserSaveError(new ApiError("Unauthorized", 401));
    expect(shown.update).not.toHaveBeenCalled();
  });
});
