import { describe, expect, it } from "vitest";
import { scopeCounts } from "./searchScopes";

describe("the counts on the search scope switch", () => {
  it("leave the server's count out while the server is still being asked", () => {
    expect(scopeCounts(1, 0, true)).toEqual({ all: undefined, local: 1, remote: undefined });
  });

  it("add up once the server answered", () => {
    expect(scopeCounts(1, 4, false)).toEqual({ all: 5, local: 1, remote: 4 });
    expect(scopeCounts(1, 0, false)).toEqual({ all: 1, local: 1, remote: 0 });
  });
});
