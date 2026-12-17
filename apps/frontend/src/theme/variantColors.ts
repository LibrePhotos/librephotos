import type { VariantColorsResolver } from "@mantine/core";
import { defaultVariantColorsResolver } from "@mantine/core";

/**
 * Mantine picks a filled button's text colour from the light scheme's primary shade, so in the
 * dark scheme the pastel accent got white text (1.7:1). A filled control in the primary colour
 * takes the scheme's own contrast colour instead (cssVariables.ts sets it per scheme).
 */
export const appVariantColorResolver: VariantColorsResolver = input => {
  const colors = defaultVariantColorsResolver(input);
  const isPrimary = input.color === undefined || input.color === input.theme.primaryColor;
  if (input.variant === "filled" && isPrimary) {
    return { ...colors, color: "var(--mantine-primary-color-contrast)" };
  }
  // The neutral secondary: a quiet grey pill with no border, like Immich's secondary buttons, so
  // secondary actions read as one family with the tonal (light) ones instead of an outlined box.
  if (input.variant === "default") {
    return {
      ...colors,
      background: "light-dark(var(--mantine-color-gray-1), var(--mantine-color-dark-5))",
      hover: "light-dark(var(--mantine-color-gray-2), var(--mantine-color-dark-4))",
      border: "1px solid transparent",
      color: "var(--mantine-color-text)",
    };
  }
  // Destructive buttons: a deep red with white text in both schemes (the dark scheme's filled shade
  // is a pastel, which made "Empty trash" pale pink).
  if (input.variant === "filled" && input.color === "red") {
    return {
      ...colors,
      background: "var(--mantine-color-red-8)",
      hover: "var(--mantine-color-red-9)",
      color: "var(--mantine-color-white)",
    };
  }
  if (input.variant === "filled" && input.color !== undefined && input.color in input.theme.colors) {
    return { ...colors, color: `light-dark(${colors.color}, var(--mantine-color-${input.color}-9))` };
  }
  return colors;
};
