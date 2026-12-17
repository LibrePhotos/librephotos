import { DEFAULT_THEME, mergeMantineTheme } from "@mantine/core";
import { describe, expect, it } from "vitest";
import { appVariantColorResolver } from "./variantColors";

const theme = mergeMantineTheme(DEFAULT_THEME, {
  primaryColor: "blue",
  primaryShade: { light: 6, dark: 2 },
  autoContrast: true,
});

const filled = (color: string) => appVariantColorResolver({ color, theme, variant: "filled", autoContrast: true });

describe("appVariantColorResolver", () => {
  it("gives a filled grey dark text in the dark scheme, where its shade is a pastel", () => {
    expect(filled("gray").color).toBe("light-dark(var(--mantine-color-white), var(--mantine-color-gray-9))");
  });

  it("keeps the deep red and the primary colour's own contrast", () => {
    expect(filled("red").color).toBe("var(--mantine-color-white)");
    expect(filled("blue").color).toBe("var(--mantine-primary-color-contrast)");
  });

  it("leaves a colour that is not in the theme as Mantine resolves it", () => {
    expect(filled("#123456").color).not.toContain("light-dark");
  });
});
