import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { editorTheme } from "./editorTheme";

const here = import.meta.dirname;
const styles = resolve(here, "../../node_modules/@mantine/core/styles");
const read = (name: string) => readFileSync(resolve(here, name), "utf8");

const components = readdirSync(here)
  .filter(name => /\.tsx?$/.test(name) && !name.includes(".test."))
  .flatMap(name => [...read(name).matchAll(/\{([^}]*)\}\s*from "@mantine\/core"/g)].flatMap(m => (m[1] ?? "").split(",")))
  .map(name => name.trim())
  .filter(name => /^[A-Z]\w+$/.test(name));

describe("the editor's stylesheets", () => {
  it("cover every Mantine component it uses", () => {
    const loaded = read("editorStyles.ts");
    const missing = [...new Set(components)].filter(
      name => existsSync(resolve(styles, `${name}.css`)) && !loaded.includes(`/${name}.css"`),
    );
    expect(missing, "Import the stylesheets of these components in src/editor/editorStyles.ts").toEqual([]);
  });

  it("draw at the web app's size: the crop frame is placed in Mantine's units", () => {
    const rootFont = /--lp-font-size-sm: (\d+)px/.exec(read("../styles.css"))?.[1];
    expect((editorTheme.scale ?? 1) * Number(rootFont), "Set ROOT_FONT_PX in editorTheme.ts to the size of --lp-font-size-sm").toBe(16);
  });

  it("define every --app-* variable the shared editor uses", () => {
    const shared = resolve(here, "../../../../packages/photo-editor/src");
    const used = readdirSync(shared, { recursive: true, encoding: "utf8" })
      .filter(name => /\.(css|tsx?)$/.test(name))
      .flatMap(name => readFileSync(resolve(shared, name), "utf8").match(/--app-[a-z0-9-]+/g) ?? []);
    const defined = readdirSync(here)
      .filter(name => name.endsWith(".css"))
      .flatMap(name => [...read(name).matchAll(/(--app-[a-z0-9-]+):/g)].map(m => m[1]));
    expect(used.length).toBeGreaterThan(0);
    expect([...new Set(used)].filter(name => !defined.includes(name)), "Define them in src/editor/PhotoEditor.css").toEqual([]);
  });
});
