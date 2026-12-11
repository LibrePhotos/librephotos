import { groupFailures, problemOf } from "./syncProblems";

const failure = (id: number, lastError: string, terminal = true) => ({
  id,
  kind: "device_scan" as const,
  attempts: 5,
  lastError,
  nextAttemptAt: 0,
  terminal,
});

describe("sync problems", () => {
  it("names the known errors in plain words", () => {
    expect(problemOf("You have requested the AUDIO permission, but it is not declared in AndroidManifest")).toBe("photoAccess");
    expect(problemOf("Network request failed")).toBe("network");
    expect(problemOf("Request failed with status 401")).toBe("signIn");
    expect(problemOf("ENOSPC: no space left on device")).toBe("storage");
    expect(problemOf("something odd")).toBe("unknown");
    expect(problemOf(null)).toBe("unknown");
  });

  it("folds the same problem of one stage into one row", () => {
    const groups = groupFailures([
      failure(1, "permission rejected"),
      failure(2, "permission rejected again", false),
      failure(3, "odd one"),
      failure(4, "other odd one"),
    ]);
    expect(groups.map((g) => [g.problem, g.count, g.terminal])).toEqual([
      ["photoAccess", 2, true],
      ["unknown", 1, true],
      ["unknown", 1, true],
    ]);
  });
});
