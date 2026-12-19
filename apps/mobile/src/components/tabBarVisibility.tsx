import { createContext, useContext, useEffect } from "react";
import { useIsFocused } from "expo-router";

type HideTabBar = () => () => void;

const HideTabBarContext = createContext<HideTabBar | null>(null);

export const HideTabBarProvider = HideTabBarContext.Provider;

export function useHideTabBar(): void {
  const hide = useContext(HideTabBarContext);
  const focused = useIsFocused();
  useEffect(() => (hide && focused ? hide() : undefined), [hide, focused]);
}
