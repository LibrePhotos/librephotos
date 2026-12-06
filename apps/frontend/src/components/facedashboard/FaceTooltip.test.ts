import { Settings } from "luxon";
import { beforeAll, describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { faceTooltipLabel } from "./FaceTooltip";

beforeAll(async () => {
  await i18n.changeLanguage("en");
  Settings.defaultLocale = "en-US";
});

describe("the tooltip of a face", () => {
  it("says how sure the suggestion is and the photo's date on one line", () => {
    expect(faceTooltipLabel("inferred", 0.89, "2019-03-04T10:15:00Z", "en")).toBe("89% sure · Mar 4, 2019");
  });

  it("leaves the date out when the face has none", () => {
    expect(faceTooltipLabel("inferred", 0.89, null, "en")).toBe("89% sure");
    expect(faceTooltipLabel("inferred", 0.89, "not a date", "en")).toBe("89% sure");
  });

  it("shows only the date outside the suggestions", () => {
    expect(faceTooltipLabel("labeled", 0.89, "2019-03-04T10:15:00Z", "en")).toBe("Mar 4, 2019");
    expect(faceTooltipLabel("labeled", 0.89, undefined, "en")).toBe("");
  });
});
