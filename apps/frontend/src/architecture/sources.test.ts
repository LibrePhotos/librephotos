import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { appSources, SOURCE_ROOTS } from "./sources.test-utils";

const tsconfig = z
  .object({ include: z.array(z.string()) })
  .parse(ts.parseConfigFileTextToJson("tsconfig.json", readFileSync(resolve("tsconfig.json"), "utf8")).config);

describe("the sources the architecture tests read", () => {
  it("are every source folder tsconfig.json compiles", () => {
    const compiled = tsconfig.include.map(folder =>
      folder.startsWith("../../") ? folder.slice("../../".length) : `apps/frontend/${folder.replace(/^\.\//, "")}`
    );
    expect(compiled, "Add the folder to SOURCE_ROOTS and to the glob in sources.test-utils.ts").toEqual([
      ...SOURCE_ROOTS,
    ]);
  });

  it.each(SOURCE_ROOTS)("include components and styles of %s, and no tests", root => {
    const paths = Object.keys(appSources).filter(path => path.startsWith(`${root}/`));
    expect(paths.some(path => path.endsWith(".tsx"))).toBe(true);
    expect(paths.some(path => path.endsWith(".module.css"))).toBe(true);
    expect(paths.filter(path => path.includes(".test"))).toEqual([]);
  });
});
