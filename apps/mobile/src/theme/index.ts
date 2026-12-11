import { createContext, useContext } from "react";
import { useColorScheme } from "react-native";
import { useSettingsStore } from "@/stores/settings";

export type ThemeColors = {
  background: string;
  card: string;
  text: string;
  muted: string;
  border: string;
  brand: string;
  danger: string;
  warning: string;
};

const light: ThemeColors = {
  background: "#ffffff",
  card: "#f4f5f7",
  text: "#11181c",
  muted: "#6b7280",
  border: "#e5e7eb",
  brand: "#208AEF",
  danger: "#dc2626",
  warning: "#b45309",
};

const dark: ThemeColors = {
  background: "#0b0d0f",
  card: "#16191d",
  text: "#ecedee",
  muted: "#9aa0a6",
  border: "#272b30",
  brand: "#4aa3ff",
  danger: "#f87171",
  warning: "#fbbf24",
};

export const themes = { light, dark };

export const viewerSheetTheme: ThemeColors = {
  background: "#1c1c1e",
  card: "#2c2c2e",
  text: "rgba(255,255,255,0.92)",
  muted: "rgba(255,255,255,0.6)",
  border: "rgba(255,255,255,0.1)",
  brand: "#4aa3ff",
  danger: "#f87171",
  warning: "#fbbf24",
};

const ThemeOverrideContext = createContext<ThemeColors | null>(null);

export const ThemeOverride = ThemeOverrideContext.Provider;

/** Resolve the effective color scheme from the settings preference + OS. */
export function useResolvedScheme(): "light" | "dark" {
  const system = useColorScheme();
  const preference = useSettingsStore(s => s.theme);
  if (preference === "system") return system === "dark" ? "dark" : "light";
  return preference;
}

export function useTheme(): ThemeColors {
  const override = useContext(ThemeOverrideContext);
  const scheme = useResolvedScheme();
  return override ?? themes[scheme];
}
