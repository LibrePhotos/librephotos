import { MemoryType } from "@librephotos/api-client";
import { memoryDayLabel, memoryMonthLabel, memoryText } from "./memoryLabels";

const day = { type: MemoryType.YEARS_AGO, date: "2019-08-24", years_ago: 7, location: "Rome" };
const month = { type: MemoryType.MONTH_YEARS_AGO, date: "2019-08-01", years_ago: 7, location: "" };

describe("memory labels", () => {
  it("names a day memory by how long ago it was, with the day underneath", () => {
    expect(memoryMonthLabel(day, "en")).toBeNull();
    expect(memoryDayLabel(day, "en")).toBe("Aug 24");
    expect(memoryText(day, (n) => `${n} years ago`, "en")).toEqual({ title: "7 years ago", details: "Rome · Aug 24" });
  });

  it("names a month memory by its month", () => {
    expect(memoryDayLabel(month, "en")).toBeNull();
    expect(memoryText(month, (n) => `${n} years ago`, "en")).toEqual({ title: "August 2019", details: "" });
  });

  it("has no label for a date it cannot read", () => {
    expect(memoryDayLabel({ ...day, date: "soon" }, "en")).toBeNull();
  });
});
