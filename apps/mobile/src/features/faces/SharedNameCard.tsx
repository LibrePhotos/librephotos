import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/theme";
import { firstName, type SharedCard } from "./sharedNames";
import type { SharedOutcome } from "./useSharedNameAnswers";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const CONFIRM_COLOR = "#16a34a";
const REJECT_COLOR = "#dc2626";
const AVATAR = 40;

export function OwnerInitial({ card, size = AVATAR }: { card: SharedCard; size?: number }) {
  const theme = useTheme();
  const name = firstName(card.from);
  return (
    <View
      testID={`shared-name-owner-${card.id}`}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.brand, alignItems: "center", justifyContent: "center" }}
    >
      <Text style={{ color: "#fff", fontWeight: "700", fontSize: size * 0.42 }}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

function AnswerButton({
  testID,
  label,
  color,
  disabled,
  onPress,
}: {
  testID: string;
  label: string;
  color: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ disabled }}
      style={{
        minWidth: 56,
        minHeight: 40,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 20,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.card,
        paddingHorizontal: 14,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

export function SharedNameHeader({
  card,
  name,
  count,
  ready,
  busy,
  allSelected,
  onRename,
  onYes,
  onNo,
  onSelectAll,
}: {
  card: SharedCard;
  name: string;
  count: number;
  ready: boolean;
  busy: boolean;
  allSelected: boolean;
  onRename: () => void;
  onYes: () => void;
  onNo: () => void;
  onSelectAll: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const question = t("faces.shared.question", { name });
  return (
    <View testID="shared-name-card" style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 6 }}>
      <OwnerInitial card={card} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Pressable
          testID="shared-name-rename"
          accessibilityRole="button"
          accessibilityLabel={t("faces.shared.rename", { name })}
          onPress={onRename}
          disabled={!ready || busy}
          hitSlop={6}
          style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          <Text numberOfLines={1} style={{ flexShrink: 1, color: theme.text, fontWeight: "700", fontSize: 16 }}>
            {question}
          </Text>
          <Icon name="edit" size={15} color={theme.muted} />
        </Pressable>
        <Text testID="shared-name-source" numberOfLines={1} style={{ color: theme.muted, fontSize: 13 }}>
          {`${t("faces.faceCount", { count })} · ${firstName(card.from)}`}
        </Text>
      </View>
      <AnswerButton testID="shared-name-no" label={t("faces.shared.no")} color={REJECT_COLOR} disabled={!ready || busy} onPress={onNo} />
      <AnswerButton testID="shared-name-yes" label={t("faces.shared.yes")} color={CONFIRM_COLOR} disabled={!ready || busy} onPress={onYes} />
      <Pressable
        testID="faces-select-all"
        accessibilityRole="checkbox"
        accessibilityLabel={t("faces.selectAll")}
        accessibilityState={{ checked: allSelected }}
        onPress={onSelectAll}
        hitSlop={8}
      >
        <Icon name={allSelected ? "checkCircle" : "circle"} size={26} color={allSelected ? theme.brand : theme.muted} />
      </Pressable>
    </View>
  );
}

function outcomeText(outcome: SharedOutcome, t: ReturnType<typeof useTranslation>["t"]): string {
  if (outcome.kind === "yes") {
    return `${outcome.answer.person.name} · ${t("faces.faceCount", { count: outcome.answer.face_ids.length })}`;
  }
  return `${t("faces.notPerson", { name: outcome.card.name })} · ${t("faces.faceCount", { count: outcome.faceIds.length })}`;
}

export function canUndo(outcome: SharedOutcome): boolean {
  return outcome.kind === "no" ? outcome.faceIds.length > 0 : outcome.answer.previous.length > 0;
}

export function SharedOutcomeBar({ outcome, busy, onUndo }: { outcome: SharedOutcome; busy: boolean; onUndo: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      testID="shared-name-outcome"
      style={{ flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 16, marginBottom: 8 + insets.bottom, padding: 12, borderRadius: 10, backgroundColor: theme.card }}
    >
      <Text numberOfLines={1} style={{ color: theme.text, flex: 1 }}>
        {outcomeText(outcome, t)}
      </Text>
      {canUndo(outcome) ? (
        <Pressable testID="shared-name-undo" accessibilityRole="button" onPress={onUndo} disabled={busy} hitSlop={8}>
          <Text style={{ color: busy ? theme.muted : theme.brand, fontWeight: "700" }}>{t("faces.undo")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
