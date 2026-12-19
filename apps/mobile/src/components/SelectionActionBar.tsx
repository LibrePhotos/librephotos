import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme, type ThemeColors } from "@/theme";
import { isGridActionAvailable, type GridAction } from "@/features/mutations/offline";
import { Icon, type IconName } from "./Icon";
import { useHideTabBar } from "./tabBarVisibility";
import { OptionSheet, type SheetOption } from "./OptionSheet";

/**
 * Bottom action bar shown while a grid is in multi-select mode (doc 05). The
 * everyday actions (favorite, add to album, share, trash) sit in the bar; the
 * rest (hide, archive, rating, set as cover, download, delete permanently) are
 * one tap away behind "More", in a sheet, so the bar stays one row on a phone.
 *
 * Offline actions (everything the outbox carries) are always enabled; online-
 * only actions (download/share/delete-permanent) render disabled with a clear
 * "needs a connection" affordance when offline. An action whose handler is left
 * out is not offered at all (nothing to save to the phone, delete-permanent
 * outside the Trash, set-cover outside an album), so the bar never shows a dead
 * button. Purely presentational — it dispatches to injected handlers, so it
 * renders in isolation under test.
 */
/** A screen's own action in the "More" sheet (a person page's "Remove from person"). */
export type SelectionExtraAction = {
  key: string;
  label: string;
  icon?: IconName;
  destructive?: boolean;
  /** Talks to the server directly: disabled, with the reason, while offline. */
  onlineOnly?: boolean;
  onPress: () => void;
};

export type SelectionActionBarProps = {
  count: number;
  isOnline: boolean;
  onFavorite: () => void;
  onHide: () => void;
  onTrash: () => void;
  onAddToAlbum: () => void;
  /** Only present in an album-detail context (remove selected from THIS album). */
  onRemoveFromAlbum?: () => void;
  /** Save the selection to the phone's gallery; left out when none of it is a server-only photo. */
  onDownload?: () => void;
  onShareLink?: () => void;
  /** Delete for good (asks first); only the Trash grid passes it. */
  onDeletePermanent?: () => void;
  /** Archive (or, on the Archive grid, unarchive) the selection. */
  onArchive?: () => void;
  /** Give every selected photo this many stars (0 clears). */
  onRate?: (rating: number) => void;
  /** Make the one selected photo the album's cover; album grids only. */
  onSetCover?: () => void;
  /** Screen-specific actions, appended to the "More" sheet. */
  extraActions?: SelectionExtraAction[];
  onCancel: () => void;
  onSelectAll?: () => void;
  /**
   * Which way each flag button goes: on Favorites the button unfavorites, on
   * Hidden it unhides, in Trash it restores, in Archive it unarchives. Defaults
   * to setting the flag.
   */
  directions?: { favorite: boolean; hidden: boolean; deleted: boolean; archived?: boolean };
};

const STARS = [1, 2, 3, 4, 5] as const;

export function SelectionActionBar(props: SelectionActionBarProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const insets = useSafeAreaInsets();
  useHideTabBar();
  const disabled = props.count === 0;
  const dir = props.directions ?? { favorite: true, hidden: true, deleted: true };
  const archiveDirection = dir.archived ?? true;

  /** Close the sheet first, then act (the action usually ends selection mode). */
  const fromSheet = (run: () => void) => () => {
    setMoreOpen(false);
    run();
  };
  const onlineOnly = (action: GridAction) => {
    const available = isGridActionAvailable(action, props.isOnline);
    return { disabled: disabled || !available, hint: available ? undefined : t("offline.needsConnection") };
  };

  const more: SheetOption[] = [
    {
      key: "hide",
      testID: "action-hide",
      icon: dir.hidden ? "hide" : "unhide",
      label: dir.hidden ? t("selection.hide") : t("selection.unhide"),
      onPress: fromSheet(props.onHide),
      disabled,
    },
  ];
  if (props.onArchive) {
    more.push({
      key: "archive",
      testID: "action-archive",
      icon: "archive",
      label: archiveDirection ? t("selection.archive") : t("selection.unarchive"),
      onPress: fromSheet(props.onArchive),
      disabled,
    });
  }
  if (props.onSetCover && props.count === 1) {
    more.push({
      key: "set-cover",
      testID: "action-set-cover",
      icon: "photo",
      label: t("selection.setCover"),
      onPress: fromSheet(props.onSetCover),
    });
  }
  if (props.onDownload) {
    more.push({
      key: "download",
      testID: "action-download",
      icon: "download",
      label: t("selection.download"),
      onPress: fromSheet(props.onDownload),
      ...onlineOnly("download"),
    });
  }
  if (props.onDeletePermanent) {
    more.push({
      key: "delete-permanent",
      testID: "action-delete-permanent",
      icon: "deleteForever",
      label: t("selection.deletePermanent"),
      onPress: fromSheet(props.onDeletePermanent),
      destructive: true,
      ...onlineOnly("deletePermanent"),
    });
  }

  for (const extra of props.extraActions ?? []) {
    const available = !extra.onlineOnly || props.isOnline;
    more.push({
      key: extra.key,
      testID: `action-${extra.key}`,
      icon: extra.icon,
      label: extra.label,
      destructive: extra.destructive,
      onPress: fromSheet(extra.onPress),
      disabled: disabled || !available,
      hint: available ? undefined : t("offline.needsConnection"),
    });
  }

  const onRate = props.onRate;

  return (
    <>
      <View
        testID="selection-top-bar"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          paddingTop: insets.top,
          backgroundColor: theme.background,
          borderBottomColor: theme.border,
          borderBottomWidth: 1,
        }}
      >
        <View style={{ height: 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 4, gap: 4 }}>
          <Pressable
            testID="selection-cancel"
            accessibilityRole="button"
            accessibilityLabel={t("selection.cancel")}
            onPress={props.onCancel}
            hitSlop={6}
            style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="close" size={24} color={theme.text} />
          </Pressable>
          <Text testID="selection-count" style={{ flex: 1, color: theme.text, fontWeight: "600", fontSize: 18 }}>
            {t("selection.selectedCount", { count: props.count })}
          </Text>
          {props.onSelectAll ? (
            <Pressable
              testID="selection-select-all"
              accessibilityRole="button"
              onPress={props.onSelectAll}
              hitSlop={8}
              style={{ paddingHorizontal: 12, paddingVertical: 8 }}
            >
              <Text style={{ color: theme.brand, fontWeight: "600", fontSize: 15 }}>{t("selection.selectAll")}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    <View
      testID="selection-action-bar"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: theme.background,
        borderTopColor: theme.border,
        borderTopWidth: 1,
        paddingHorizontal: 4,
        paddingTop: 6,
        paddingBottom: 8 + insets.bottom,
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-around" }}>
        {props.onShareLink ? (
          <BarButton
            testID="action-share-link"
            icon="share"
            label={t("selection.share")}
            onPress={props.onShareLink}
            disabled={onlineOnly("shareLink").disabled}
            theme={theme}
          />
        ) : null}
        <BarButton
          testID="action-favorite"
          icon={dir.favorite ? "starOutline" : "star"}
          label={dir.favorite ? t("selection.favorite") : t("selection.unfavorite")}
          onPress={props.onFavorite}
          disabled={disabled}
          theme={theme}
        />
        <BarButton testID="action-add-album" icon="add" label={t("selection.add")} onPress={props.onAddToAlbum} disabled={disabled} theme={theme} />
        <BarButton
          testID="action-trash"
          icon={dir.deleted ? "trash" : "restore"}
          label={dir.deleted ? t("selection.trash") : t("selection.restore")}
          onPress={props.onTrash}
          disabled={disabled}
          theme={theme}
        />
        {props.onRemoveFromAlbum ? (
          <BarButton testID="action-remove-album" icon="close" label={t("mutations.remove")} onPress={props.onRemoveFromAlbum} disabled={disabled} theme={theme} />
        ) : null}
        <BarButton testID="action-more" icon="more" label={t("selection.more")} onPress={() => setMoreOpen(true)} disabled={disabled} theme={theme} />
      </View>

      <OptionSheet
        visible={moreOpen}
        title={t("selection.moreTitle")}
        options={more}
        onClose={() => setMoreOpen(false)}
        testID="selection-more-sheet"
      >
        {onRate ? (
          <View style={{ paddingVertical: 10, borderBottomColor: theme.border, borderBottomWidth: 1, gap: 8 }}>
            <Text style={{ color: theme.text, fontSize: 15 }}>{t("selection.rating")}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {STARS.map((stars) => (
                <Pressable
                  key={stars}
                  testID={`action-rate-${stars}`}
                  accessibilityRole="button"
                  accessibilityLabel={t("selection.ratingStars", { count: stars })}
                  onPress={fromSheet(() => onRate(stars))}
                  hitSlop={6}
                  style={{ padding: 4 }}
                >
                  <Icon name="starOutline" size={26} color={theme.brand} />
                </Pressable>
              ))}
              <Pressable
                testID="action-rate-0"
                accessibilityRole="button"
                onPress={fromSheet(() => onRate(0))}
                hitSlop={6}
                style={{ marginLeft: "auto", padding: 4 }}
              >
                <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("selection.clearRating")}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </OptionSheet>
    </View>
    </>
  );
}

function BarButton({
  icon,
  label,
  onPress,
  disabled,
  theme,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  theme: ThemeColors;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={{ flex: 1, maxWidth: 88, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 2, opacity: disabled ? 0.4 : 1 }}
    >
      <Icon name={icon} size={22} color={theme.text} />
      <Text numberOfLines={1} style={{ color: theme.text, fontSize: 11, fontWeight: "600" }}>
        {label}
      </Text>
    </Pressable>
  );
}
