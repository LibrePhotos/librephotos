import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const fontDir = resolve(__dirname, "../../../../packages/photo-editor/src/font");
const stylesheet = readFileSync(resolve(fontDir, "interfaceFont.css"), "utf8");

const family = (name: string) => stylesheet.indexOf(name, stylesheet.indexOf("--lp-font-family:"));

describe("the interface font", () => {
  it("comes after the fonts of macOS, Windows and Android, and before the names Linux maps to Nimbus Sans", () => {
    const order = ["-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Inter", "Helvetica", "Arial"].map(
      family
    );
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("names every font file it ships, and no other", () => {
    const named = [...stylesheet.matchAll(/url\("\.\/([\w-]+\.woff2)/g)].map(match => match[1]).sort();
    const shipped = readdirSync(fontDir).filter(name => name.endsWith(".woff2"));
    expect(named).toEqual(shipped.sort());
  });

  it("ships with its license in every build of the web app", () => {
    const license = readFileSync(resolve(fontDir, "LICENSE.txt"), "utf8").trim();
    expect(readFileSync(resolve(__dirname, "../../public/THIRD-PARTY-NOTICES.txt"), "utf8")).toContain(license);
  });
});
