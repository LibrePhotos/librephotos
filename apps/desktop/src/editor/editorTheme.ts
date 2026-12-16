import {
  Button,
  Input,
  Menu,
  Modal,
  Tooltip,
  createTheme,
  defaultVariantColorsResolver,
  v8CssVariablesResolver,
  type CSSVariablesResolver,
  type MantineColorsTuple,
  type VariantColorsResolver,
} from "@mantine/core";
import classes from "./editorTheme.module.css";
import { modalTitleStyles } from "./hostDialogs";

const ROOT_FONT_PX = 14;

const DARK: MantineColorsTuple = ["#ececee", "#c4c4ca", "#9a9aa2", "#7c7c85", "#37373d", "#2a2a2f", "#1f1f23", "#121214", "#0d0d0f", "#08080a"];
const BRAND: MantineColorsTuple = ["#eaf2fe", "#d4e4fd", "#a8c7fa", "#7cacf8", "#4c8df6", "#2b74ee", "#1a66d2", "#1557b5", "#114894", "#0b3670"];

const variantColors: VariantColorsResolver = input => {
  const colors = defaultVariantColorsResolver(input);
  const primary = input.color === undefined || input.color === input.theme.primaryColor;
  if (input.variant === "filled" && primary) return { ...colors, color: "var(--mantine-primary-color-contrast)" };
  if (input.variant === "default") {
    return {
      ...colors,
      background: "var(--mantine-color-dark-5)",
      hover: "var(--mantine-color-dark-4)",
      border: "1px solid transparent",
      color: "var(--mantine-color-text)",
    };
  }
  if (input.variant === "filled" && input.color === "red") {
    return { ...colors, background: "var(--mantine-color-red-8)", hover: "var(--mantine-color-red-9)", color: "var(--mantine-color-white)" };
  }
  return colors;
};

const tint = (color: string, share: number): string => `color-mix(in srgb, var(--mantine-color-${color}) ${share}%, transparent)`;

export const editorCssVariables: CSSVariablesResolver = theme => {
  const base = v8CssVariablesResolver(theme);
  const tints = Object.fromEntries(
    Object.keys(theme.colors)
      .filter(color => color !== "dark" && color !== "gray")
      .flatMap(color => [
        [`--mantine-color-${color}-light`, tint(`${color}-filled`, 18)],
        [`--mantine-color-${color}-light-hover`, tint(`${color}-filled`, 24)],
        [`--mantine-color-${color}-light-color`, `var(--mantine-color-${color}-2)`],
        [`--mantine-color-${color}-text`, `var(--mantine-color-${color}-2)`],
        [`--mantine-color-${color}-outline`, `var(--mantine-color-${color}-3)`],
        [`--mantine-color-${color}-outline-hover`, tint(`${color}-3`, 12)],
      ]),
  );
  return {
    ...base,
    dark: {
      ...base.dark,
      ...tints,
      "--mantine-primary-color-light": tint("brand-filled", 18),
      "--mantine-primary-color-light-hover": tint("brand-filled", 24),
      "--mantine-primary-color-light-color": "var(--mantine-color-brand-2)",
      "--mantine-color-anchor": "var(--mantine-color-brand-2)",
      "--mantine-primary-color-contrast": "var(--mantine-color-brand-9)",
    },
  };
};

export const editorTheme = createTheme({
  scale: 16 / ROOT_FONT_PX,
  primaryColor: "brand",
  primaryShade: { light: 6, dark: 2 },
  autoContrast: true,
  variantColorResolver: variantColors,
  colors: { dark: DARK, brand: BRAND },
  defaultRadius: "md",
  fontFamily: "var(--lp-font-family)",
  components: {
    Modal: Modal.extend({
      defaultProps: { centered: true, size: 520, radius: "lg", padding: 24, overlayProps: { backgroundOpacity: 0.55, blur: 2 } },
      classNames: { content: classes.dialog },
      styles: modalTitleStyles,
    }),
    Menu: Menu.extend({
      defaultProps: { radius: "md", shadow: "md", offset: 6 },
      classNames: {
        dropdown: classes.menu,
        item: classes.menuItem,
        itemLabel: classes.menuItemLabel,
        itemSection: classes.menuItemSection,
        label: classes.menuLabel,
        divider: classes.menuDivider,
      },
    }),
    Tooltip: Tooltip.extend({
      defaultProps: { events: { hover: true, focus: true, touch: false }, openDelay: 400 },
      classNames: { tooltip: classes.tooltip },
    }),
    Button: Button.extend({ classNames: { root: classes.button } }),
    Input: Input.extend({ classNames: { wrapper: classes.inputWrapper } }),
  },
});
