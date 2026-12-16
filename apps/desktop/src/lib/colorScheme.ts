import { onPreferencesChange, preferences, resolveScheme, type ColorScheme, type ResolvedScheme } from "../db/preferences";
import { setWindowTheme } from "../platform";

type WindowTheme = ResolvedScheme | null;

let viewerShowing = true;
let refresh: () => void = () => undefined;

function windowThemeFor(choice: ColorScheme, viewer: boolean): WindowTheme {
  if (viewer) return "dark";
  return choice === "auto" ? null : choice;
}

export function setViewerShowing(showing: boolean): void {
  if (showing === viewerShowing) return;
  viewerShowing = showing;
  refresh();
}

export function startColorScheme(): () => void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  let systemDark = media.matches;
  let windowTheme: WindowTheme | undefined;
  const paint = () => {
    document.documentElement.dataset.lpScheme = resolveScheme(preferences().colorScheme, systemDark);
  };
  const apply = () => {
    const wanted = windowThemeFor(preferences().colorScheme, viewerShowing);
    if (wanted !== windowTheme) {
      windowTheme = wanted;
      void setWindowTheme(wanted).then(() => {
        if (windowTheme !== null) return;
        systemDark = media.matches;
        paint();
      });
    }
    paint();
  };
  const onSystemChange = () => {
    if (windowTheme !== null) return;
    systemDark = media.matches;
    paint();
  };
  refresh = apply;
  apply();
  media.addEventListener("change", onSystemChange);
  const off = onPreferencesChange(apply);
  return () => {
    refresh = () => undefined;
    media.removeEventListener("change", onSystemChange);
    off();
  };
}
