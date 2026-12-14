/** A range's ends and values as the presets and the range fields write them. */
import { beforeAll, describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { formatRangeEnds, formatRangeValue } from "./searchFilterLabels";
import { RANGE_FIELDS } from "./searchFilterRanges";

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

const context = { t: i18n.t, language: "en-US" };
const field = (id: string) => defined(RANGE_FIELDS.find(candidate => candidate.id === id));

describe("formatRangeValue", () => {
  it("writes each value with its unit", () => {
    expect(formatRangeValue(field("iso"), 3200, context)).toBe("3,200");
    expect(formatRangeValue(field("aperture"), 1.4, context)).toBe("f/1.4");
    expect(formatRangeValue(field("focal"), 35, context)).toBe("35 mm");
    expect(formatRangeValue(field("shutter"), 1 / 250, context)).toBe("1/250 s");
  });
});

describe("a range's two ends", () => {
  it("writes the unit on both, except for seconds", () => {
    const ends = (id: string, low: number, high: number) =>
      formatRangeEnds(defined(RANGE_FIELDS.find(field => field.id === id)), low, high, context);
    expect(ends("focal", 24, 35)).toEqual({ low: "24 mm", high: "35 mm" });
    expect(ends("shutter", 0.002, 0.016666666666666666)).toEqual({ low: "1/500", high: "1/60" });
  });
});
