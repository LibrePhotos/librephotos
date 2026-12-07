import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useApiClient } from "@librephotos/api-client";
import { useTheme } from "@/theme";
import { Chip, chipRowStyle } from "@/features/viewer/InfoPrimitives";
import { OverlaySheet } from "@/features/viewer/ViewerSheets";
import { tagPhotos, useAllTags } from "@/features/viewer/usePhotoTags";

const MAX_SUGGESTIONS = 12;

export type BulkTagResult = { kind: "tagged"; name: string; sent: number; failed: number } | { kind: "failed" };

export function BulkTagSheet({
  photos,
  onClose,
}: {
  photos: string[] | null;
  onClose: (result: BulkTagResult | null) => void;
}) {
  const { t } = useTranslation();
  return (
    <OverlaySheet
      visible={photos !== null}
      title={t("selection.addTagTitle", { count: photos?.length ?? 0 })}
      onClose={() => onClose(null)}
      testID="bulk-tag-sheet"
    >
      {photos !== null ? <BulkTagEditor photos={photos} onClose={onClose} /> : null}
    </OverlaySheet>
  );
}

function BulkTagEditor({ photos, onClose }: { photos: string[]; onClose: (result: BulkTagResult) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const allTags = useAllTags(true);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const typed = text.trim();
  const suggestions = useMemo(() => {
    const needle = typed.toLowerCase();
    return allTags.filter((tag) => (needle ? tag.name.toLowerCase().includes(needle) : true)).slice(0, MAX_SUGGESTIONS);
  }, [allTags, typed]);

  const add = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const outcome = await tagPhotos(client, trimmed, allTags, photos);
      onClose(
        outcome.sent > 0
          ? { kind: "tagged", name: trimmed, sent: outcome.sent, failed: outcome.failed }
          : { kind: "failed" }
      );
    } catch {
      onClose({ kind: "failed" });
    }
  };

  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <TextInput
          testID="bulk-tag-input"
          value={text}
          onChangeText={setText}
          placeholder={t("viewer.addTag")}
          placeholderTextColor={theme.muted}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          editable={!busy}
          onSubmitEditing={() => void add(text)}
          style={{
            flex: 1,
            minHeight: 44,
            borderWidth: 1,
            borderColor: theme.border,
            borderRadius: 10,
            paddingHorizontal: 12,
            color: theme.text,
            backgroundColor: theme.background,
          }}
        />
        {busy ? (
          <ActivityIndicator testID="bulk-tag-busy" size="small" color={theme.muted} />
        ) : (
          <Pressable
            testID="bulk-tag-add"
            onPress={() => void add(text)}
            disabled={!typed}
            accessibilityRole="button"
            accessibilityState={{ disabled: !typed }}
            hitSlop={8}
            style={{ minHeight: 44, justifyContent: "center", opacity: typed ? 1 : 0.45 }}
          >
            <Text style={{ color: theme.brand, fontWeight: "700" }}>{t("viewer.add")}</Text>
          </Pressable>
        )}
      </View>
      {suggestions.length > 0 ? (
        <View testID="bulk-tag-suggestions" style={chipRowStyle()}>
          {suggestions.map((tag) => (
            <Chip
              key={tag.id}
              testID={`bulk-tag-suggestion-${tag.id}`}
              label={tag.name}
              disabled={busy}
              onPress={() => void add(tag.name)}
            />
          ))}
        </View>
      ) : null}
    </>
  );
}
