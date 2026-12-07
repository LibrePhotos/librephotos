import { useState } from "react";
import { Pressable } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, useApiClient } from "@librephotos/api-client";
import { autoAlbums } from "@librephotos/local-db";
import { Icon } from "@/components/Icon";
import { OptionSheet } from "@/components/OptionSheet";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { DEFAULT_EVENT_SORT, EVENT_SORTS, type EventSort } from "@/lib/albumSort";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { AlbumsListScreen } from "./AlbumsListScreen";

export function EventsListScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const isOnline = useOnlineStatus();
  const pushToast = useToastStore((s) => s.push);
  const [sort, setSort] = useState<EventSort>(DEFAULT_EVENT_SORT);
  const [menuOpen, setMenuOpen] = useState(false);

  const regenerate = useMutation({
    mutationFn: () => endpoints.generateEventAlbums(client),
    onSuccess: (result) =>
      pushToast({
        level: "info",
        message: result.already_running ? t("common.jobAlreadyRunning") : t("event.regenerateStarted"),
      }),
    onError: () => pushToast({ level: "error", message: t("event.regenerateFailed") }),
  });

  return (
    <>
      <AlbumsListScreen
        title={t("explore.autoAlbums")}
        queryKey={["auto-albums", sort]}
        query={async (db) =>
          (await autoAlbums(db, sort)).map((a) => ({
            id: a.id,
            title: a.title,
            coverHash: a.cover_hash,
            photoCount: a.photo_count,
          }))
        }
        hrefFor={(albumId) => `/albums/events/${albumId}`}
        testID="events-list"
        sort={{
          value: sort,
          isDefault: sort === DEFAULT_EVENT_SORT,
          options: EVENT_SORTS.map((key) => ({ key, label: t(`albumSort.${key}`), onSelect: () => setSort(key) })),
        }}
        headerActions={
          <Pressable
            testID="events-menu-button"
            accessibilityRole="button"
            accessibilityLabel={t("event.listMenu")}
            onPress={() => setMenuOpen(true)}
            hitSlop={8}
            style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="more" size={22} color={theme.text} />
          </Pressable>
        }
      />
      <OptionSheet
        visible={menuOpen}
        title={t("explore.autoAlbums")}
        testID="events-menu"
        onClose={() => setMenuOpen(false)}
        options={[
          {
            key: "regenerate",
            icon: "refresh",
            label: t("event.regenerate"),
            disabled: !isOnline || regenerate.isPending,
            hint: isOnline ? undefined : t("offline.needsConnection"),
            onPress: () => {
              setMenuOpen(false);
              regenerate.mutate();
            },
          },
        ]}
      />
    </>
  );
}
