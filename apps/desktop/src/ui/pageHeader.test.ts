import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(import.meta.dirname, "controls.css"), "utf8");

function rule(selector: string): Map<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const body = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1];
  if (body === undefined) throw new Error(`${selector} is not in controls.css`);
  return new Map(
    body
      .split(";")
      .map(line => line.split(":").map(part => part.trim()))
      .filter((pair): pair is [string, string] => pair.length === 2 && pair[0] !== "")
      .map(([name, value]) => [name, value]),
  );
}

describe("the page header in a narrow window", () => {
  it("moves the toolbar below the title instead of squeezing the title", () => {
    const header = rule(".page-header");
    expect(header.get("display"), "Lay out .page-header as a wrapping flex row").toBe("flex");
    expect(header.get("flex-wrap")).toBe("wrap");
    expect(rule(".page-actions").get("flex-wrap"), "Let the toolbar wrap when it alone is wider than the page").toBe("wrap");
  });

  it("breaks a title only between words", () => {
    expect(rule(".page-title").get("overflow-wrap"), "overflow-wrap: anywhere lets the title shrink to one letter per line").not.toBe("anywhere");
  });
});
