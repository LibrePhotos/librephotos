import { Ionicons } from "@expo/vector-icons";
import { useCallback, useState } from "react";
import { Tabs } from "expo-router";
import type { ColorValue } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/theme";
import { HideTabBarProvider } from "@/components/tabBarVisibility";

/**
 * Bottom tabs: Photos, Collections, Search (doc 08). Backup and the profile
 * moved behind the avatar in the top-right corner, like Google Photos and
 * Apple Photos keep their tab bars short. The Collections tab keeps its
 * `albums` route name so existing `/albums/...` links stay valid.
 *
 * Two device-run bugs are fixed here and are easy to reintroduce:
 *
 *  1. Icons were bare Unicode glyphs (`▦ ▧ ⌕ ↑ ☺`) in a `<Text>`. iOS's system
 *     font has no glyph for most of them, so they rendered as blank space on a
 *     real iPhone (they look fine in a desktop editor). Icons must come from a
 *     real icon font — `@expo/vector-icons` is bundled inside Expo Go, so it
 *     adds no native code and works without a dev build.
 *  2. `<Tabs.Screen name>` must match the *route* name, not the URL. A folder
 *     with only an `index.tsx` and no `_layout.tsx` registers as `search/index`,
 *     so `name="search"` matched nothing and those two tabs silently rendered
 *     with default options — no icon and no label. Every tab folder here has a
 *     `_layout.tsx`; keep it that way when adding one.
 */
export default function TabsLayout() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [hiders, setHiders] = useState(0);
  const hide = useCallback(() => {
    setHiders((n) => n + 1);
    return () => setHiders((n) => n - 1);
  }, []);

  return (
    <HideTabBarProvider value={hide}>
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.brand,
        tabBarInactiveTintColor: theme.muted,
        tabBarStyle: hiders > 0 ? { display: "none" } : { backgroundColor: theme.background, borderTopColor: theme.border },
        tabBarLabelStyle: { fontSize: 11, marginBottom: 2 },
        tabBarLabelPosition: "below-icon",
        tabBarAllowFontScaling: false,
      }}
    >
      <Tabs.Screen
        name="photos"
        options={{
          title: t("tabs.photos"),
          tabBarLabel: t("tabs.photos"),
          tabBarIcon: tabIcon("images", "images-outline"),
        }}
      />
      <Tabs.Screen
        name="albums"
        options={{
          title: t("tabs.collections"),
          tabBarLabel: t("tabs.collections"),
          tabBarIcon: tabIcon("albums", "albums-outline"),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: t("tabs.search"),
          tabBarLabel: t("tabs.search"),
          tabBarIcon: tabIcon("search", "search-outline"),
        }}
      />
    </Tabs>
    </HideTabBarProvider>
  );
}

type IoniconName = React.ComponentProps<typeof Ionicons>["name"];

/**
 * Build a `tabBarIcon` renderer. expo-router hands it `{ color, size, focused }`
 * from the navigator, so the icon follows the active/inactive tint and switches
 * to the filled variant when selected.
 */
function tabIcon(active: IoniconName, inactive: IoniconName) {
  return function TabIcon({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) {
    return <Ionicons name={focused ? active : inactive} size={size ?? 24} color={color} />;
  };
}
