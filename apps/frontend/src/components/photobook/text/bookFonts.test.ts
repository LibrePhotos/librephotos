import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const fontDir = resolve(__dirname, "fonts");
const stylesheet = readFileSync(resolve(__dirname, "bookFonts.module.css"), "utf8");

describe("the photo book fonts", () => {
  it("names every font file they ship, and no other", () => {
    const named = [...stylesheet.matchAll(/url\("\.\/fonts\/(\w+\.woff2)"\)/g)].map(match => match[1]).sort();
    const shipped = readdirSync(fontDir).filter(name => name.endsWith(".woff2"));
    expect(named).toEqual(shipped.sort());
  });

  it("ship with their licenses in every build of the web app", () => {
    const notices = readFileSync(resolve(__dirname, "../../../../public/THIRD-PARTY-NOTICES.txt"), "utf8");
    for (const license of ["loraLicense.txt", "caveatLicense.txt"]) {
      expect(notices).toContain(readFileSync(resolve(fontDir, license), "utf8").trim());
    }
  });
});
