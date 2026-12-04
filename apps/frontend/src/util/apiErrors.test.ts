import { beforeAll, expect, it } from "vitest";
import { ApiError } from "../api_client/api";
import i18n from "../i18n";
import { savingProblem } from "./apiErrors";

beforeAll(() => i18n.changeLanguage("en"));

it.each([
  ["not_confirmed", "You did not confirm that it is you."],
  ["cannot_ask", "This computer could not check that it is you"],
  ["already_asking", "There is already a window that asks if it is you."],
])("says in the language of the page that %s", (code, text) => {
  const body = { errors: [{ code, message: "the sentence of the program" }] };

  expect(savingProblem(new ApiError("refused", 409, null, "/", body))).toContain(text);
});
