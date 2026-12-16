import { joinSummary, monthSpan, shortDay } from "./albumSummary";

describe("album summary", () => {
  it("spans the months the photos were taken in, once when they share a month", () => {
    const march = Date.UTC(2019, 2, 15, 12);
    const feb = Date.UTC(2021, 1, 10, 12);
    expect(monthSpan([feb, null, march], "en")).toBe("Mar 2019 – Feb 2021");
    expect(monthSpan([march, march + 3_600_000], "en")).toBe("Mar 2019");
    expect(monthSpan([null], "en")).toBe("");
  });

  it("joins the parts it has with a middle dot", () => {
    expect(joinSummary(["18 photos", "", null, "Mar 2019"])).toBe("18 photos · Mar 2019");
  });

  it("names an event's day with its year", () => {
    expect(shortDay(Date.UTC(2018, 6, 19, 12), "en")).toBe("Jul 19, 2018");
    expect(shortDay(null, "en")).toBe("");
  });
});
