import { useState } from "react";
import { Switch, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { RatingMode, type User } from "@librephotos/api-client";
import { ChoiceChips } from "@/components/ChoiceChips";
import { useSaveUser } from "@/features/profile/useSaveUser";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";

type Patch = Partial<Pick<User, "confidence" | "semantic_search_topk" | "rating_mode" | "share_people_names" | "show_whats_new" | "show_memories_in_timeline">>;

const THINGS_CHOICES = [
  { value: 0.5, key: "sure" },
  { value: 0.1, key: "standard" },
  { value: 0.05, key: "more" },
  { value: 0, key: "all" },
] as const;

const SIMILAR_CHOICES = [100, 50, 10, 0] as const;

export function UserPreferences({ user, isOnline }: { user: User | undefined; isOnline: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const save = useSaveUser();
  const pushToast = useToastStore((s) => s.push);
  const [pending, setPending] = useState<Patch>({});
  if (!user) return null;
  const shown = { ...user, ...pending };
  const disabled = !isOnline || Object.keys(pending).length > 0;

  const change = async (patch: Patch) => {
    setPending(patch);
    try {
      await save(patch);
      pushToast({ level: "info", message: t("settings.saved") });
    } catch {
      pushToast({ level: "error", message: t("settings.saveError") });
    } finally {
      setPending({});
    }
  };

  return (
    <View testID="user-preferences">
      <ChoiceChips
        testID="rating-style"
        label={t("settings.ratingStyle")}
        hint={t(`settings.ratingStyleHint.${shown.rating_mode}`, { stars: shown.favorite_min_rating })}
        choices={RatingMode.options.map((mode) => ({ value: mode, label: t(`settings.ratingStyleOption.${mode}`) }))}
        selected={shown.rating_mode}
        onSelect={(rating_mode) => void change({ rating_mode })}
        disabled={disabled}
      />
      <ChoiceChips
        testID="things-confidence"
        label={t("settings.things")}
        hint={t("settings.thingsHint")}
        choices={THINGS_CHOICES.map((c) => ({ value: c.value, label: t(`settings.thingsChoice.${c.key}`) }))}
        selected={shown.confidence}
        onSelect={(confidence) => void change({ confidence })}
        disabled={disabled}
      />
      <ChoiceChips
        testID="semantic-topk"
        label={t("settings.lookalikes")}
        hint={t("settings.lookalikesHint")}
        choices={SIMILAR_CHOICES.map((most) => ({
          value: most,
          label: most === 0 ? t("settings.lookalikesNone") : t("settings.lookalikesUpTo", { number: most }),
        }))}
        selected={shown.semantic_search_topk}
        onSelect={(semantic_search_topk) => void change({ semantic_search_topk })}
        disabled={disabled}
      />
      <SwitchRow
        testID="toggle-share-people-names"
        label={t("settings.sharePeopleNames")}
        hint={t("settings.sharePeopleNamesHint")}
        value={shown.share_people_names ?? false}
        disabled={disabled}
        onChange={(share_people_names) => void change({ share_people_names })}
        textColor={theme.text}
        mutedColor={theme.muted}
      />
      {shown.show_whats_new === undefined ? null : (
        <SwitchRow
          testID="toggle-show-whats-new"
          label={t("settings.showWhatsNew")}
          hint={t("settings.showWhatsNewHint")}
          value={shown.show_whats_new}
          disabled={disabled}
          onChange={(show_whats_new) => void change({ show_whats_new })}
          textColor={theme.text}
          mutedColor={theme.muted}
        />
      )}
      {shown.show_memories_in_timeline === undefined ? null : (
        <SwitchRow
          testID="toggle-show-memories-in-timeline"
          label={t("settings.showMemoriesInTimeline")}
          hint={t("settings.showMemoriesInTimelineHint")}
          value={shown.show_memories_in_timeline}
          disabled={disabled}
          onChange={(show_memories_in_timeline) => void change({ show_memories_in_timeline })}
          textColor={theme.text}
          mutedColor={theme.muted}
        />
      )}
    </View>
  );
}

function SwitchRow({
  label,
  hint,
  value,
  disabled,
  onChange,
  textColor,
  mutedColor,
  testID,
}: {
  label: string;
  hint: string;
  value: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
  textColor: string;
  mutedColor: string;
  testID: string;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: textColor }}>{label}</Text>
        <Text style={{ color: mutedColor, fontSize: 12, marginTop: 2 }}>{hint}</Text>
      </View>
      <Switch testID={testID} value={value} disabled={disabled} onValueChange={onChange} />
    </View>
  );
}
