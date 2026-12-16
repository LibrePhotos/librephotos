import { describe, expect, it } from "vitest";
import { townTitles } from "./townTitles";

describe("town titles", () => {
  it("adds the region only to towns that share a name", () => {
    expect(
      townTitles([
        { town: "Paris", region: "Île-de-France" },
        { town: "Lyon", region: "Auvergne-Rhône-Alpes" },
        { town: "Paris", region: "Texas" },
        { town: "Springfield", region: "" },
        { town: "Springfield", region: "Illinois" },
      ]),
    ).toEqual(["Paris, Île-de-France", "Lyon", "Paris, Texas", "Springfield", "Springfield, Illinois"]);
  });
});
