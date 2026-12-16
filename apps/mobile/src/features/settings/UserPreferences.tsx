import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { RatingMode, type User } from "@librephotos/api-client";
import { OptionSheet } from "@/components/OptionSheet";
import { SegmentedControl } from "@/components/SegmentedControl";
import { FieldLabel, NavRow, ToggleRow } from "@/components/SettingRows";
import { useSaveUser } from "@/features/profile/useSaveUser";
import { useToastStore } from "@/stores/toasts";

type Patch = Partial<
  Pick<
    User,
    | "confidence"
    | "semantic_search_topk"
    | "rating_mode"
    | "share_people_names"
    | "show_whats_new"
    | "show_memories_in_timeline"
    | "slideshow_interval"
    | "duplicate_sensitivity"
  >
>;

const THINGS_CHOICES = [
  { value: 0.5, key: "sure" },
  { value: 0.1, key: "standard" },
  { value: 0.05, key: "more" },
  { value: 0, key: "all" },
] as const;

const SIMILAR_CHOICES = [100, 50, 10, 0] as const;

export const SLIDESHOW_SECONDS = [3, 5, 10, 15, 30] as const;

const DUPLICATE_CHOICES = ["strict", "normal", "loose"] as const;

function usePreferenceSaver(user: User | undefined, isOnline: boolean) {
  const { t } = useTranslation();
  const save = useSaveUser();
  const pushToast = useToastStore((s) => s.push);
  const [pending, setPending] = useState<Patch>({});
  const shown = user ? { ...user, ...pending } : undefined;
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
  return { shown, disabled, change };
}

export function UserPreferences({
  user,
  isOnline,
  favoriteThreshold,
  children,
}: {
  user: User | undefined;
  isOnline: boolean;
  favoriteThreshold?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const { shown, disabled, change } = usePreferenceSaver(user, isOnline);
  if (!shown) return null;

  return (
    <View testID="user-preferences">
      <FieldLabel>{t("settings.ratingStyle")}</FieldLabel>
      <SegmentedControl
        testID="rating-style"
        segments={RatingMode.options.map((mode) => ({ value: mode, label: t(`settings.ratingStyleOption.${mode}`) }))}
        selected={shown.rating_mode}
        onSelect={(rating_mode) => void change({ rating_mode })}
        disabled={disabled}
      />
      {shown.rating_mode === "stars" ? favoriteThreshold : null}
      <ToggleRow
        testID="toggle-share-people-names"
        label={t("settings.sharePeopleNames")}
        value={shown.share_people_names ?? false}
        disabled={disabled}
        onChange={(share_people_names) => void change({ share_people_names })}
      />
      {shown.show_whats_new === undefined ? null : (
        <ToggleRow
          testID="toggle-show-whats-new"
          label={t("settings.showWhatsNew")}
          value={shown.show_whats_new}
          disabled={disabled}
          onChange={(show_whats_new) => void change({ show_whats_new })}
        />
      )}
      {children}
    </View>
  );
}

type Choice<T> = { value: T; label: string };

function ChoiceRow<T extends string | number>({
  label,
  choices,
  selected,
  onSelect,
  disabled,
  testID,
}: {
  label: string;
  choices: readonly Choice<T>[];
  selected: T | undefined;
  onSelect: (value: T) => void;
  disabled: boolean;
  testID: string;
}) {
  const [open, setOpen] = useState(false);
  const current = choices.find((choice) => choice.value === selected);
  return (
    <>
      <NavRow testID={testID} label={label} value={current?.label} valueTestID={`${testID}-value`} disabled={disabled} onPress={() => setOpen(true)} />
      <OptionSheet
        visible={open}
        title={label}
        testID={`${testID}-sheet`}
        onClose={() => setOpen(false)}
        options={choices.map((choice) => ({
          key: String(choice.value),
          label: choice.label,
          selected: choice.value === selected,
          testID: `${testID}-${choice.value}`,
          onPress: () => {
            setOpen(false);
            onSelect(choice.value);
          },
        }))}
      />
    </>
  );
}

export function SlideshowRow({ user, isOnline }: { user: User | undefined; isOnline: boolean }) {
  const { t } = useTranslation();
  const { shown, disabled, change } = usePreferenceSaver(user, isOnline);
  if (!shown) return null;
  return (
    <ChoiceRow
      testID="slideshow-interval"
      label={t("settings.slideshow")}
      choices={SLIDESHOW_SECONDS.map((seconds) => ({ value: seconds, label: t("settings.seconds", { count: seconds }) }))}
      selected={shown.slideshow_interval}
      onSelect={(slideshow_interval) => void change({ slideshow_interval })}
      disabled={disabled}
    />
  );
}

export function AdvancedPreferences({ user, isOnline }: { user: User | undefined; isOnline: boolean }) {
  const { t } = useTranslation();
  const { shown, disabled, change } = usePreferenceSaver(user, isOnline);
  if (!shown) return null;
  return (
    <View testID="advanced-preferences">
      <ChoiceRow
        testID="things-confidence"
        label={t("settings.things")}
        choices={THINGS_CHOICES.map((c) => ({ value: c.value, label: t(`settings.thingsChoice.${c.key}`) }))}
        selected={shown.confidence}
        onSelect={(confidence) => void change({ confidence })}
        disabled={disabled}
      />
      <ChoiceRow
        testID="semantic-topk"
        label={t("settings.lookalikes")}
        choices={SIMILAR_CHOICES.map((most) => ({
          value: most,
          label: most === 0 ? t("settings.lookalikesNone") : t("settings.lookalikesUpTo", { number: most }),
        }))}
        selected={shown.semantic_search_topk}
        onSelect={(semantic_search_topk) => void change({ semantic_search_topk })}
        disabled={disabled}
      />
      <ChoiceRow
        testID="duplicate-sensitivity"
        label={t("settings.duplicates")}
        choices={DUPLICATE_CHOICES.map((value) => ({ value, label: t(`settings.duplicatesChoice.${value}`) }))}
        selected={shown.duplicate_sensitivity}
        onSelect={(duplicate_sensitivity) => void change({ duplicate_sensitivity })}
        disabled={disabled}
      />
    </View>
  );
}

export function MemoriesStripSwitch({ user, isOnline }: { user: User | undefined; isOnline: boolean }) {
  const { t } = useTranslation();
  const { shown, disabled, change } = usePreferenceSaver(user, isOnline);
  if (shown?.show_memories_in_timeline === undefined) return null;
  return (
    <ToggleRow
      testID="toggle-show-memories-in-timeline"
      label={t("settings.showMemoriesInTimeline")}
      value={shown.show_memories_in_timeline}
      disabled={disabled}
      onChange={(show_memories_in_timeline) => void change({ show_memories_in_timeline })}
    />
  );
}
