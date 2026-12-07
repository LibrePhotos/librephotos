import { useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Pressable, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { UNKNOWN_PERSON_NAME, type PersonFace, type SetFacesLabelResponse } from "@librephotos/api-client";
import { Icon, type IconName } from "@/components/Icon";
import { useTheme } from "@/theme";
import { AssignNameSheet } from "./AssignNameSheet";
import { faceImageUrl } from "./faceImage";
import { rejectLabel, reviewQuestion, swipeAnswer, withNewFaces, type ReviewAnswer } from "./reviewAnswers";
import { answersFor, type FaceGroup, type FaceTab } from "./faceTabs";
import type { FaceEdits } from "./useFaceEdits";

const CONFIRM_COLOR = "#16a34a";
const REJECT_COLOR = "#dc2626";

type LastLabel = { answer: SetFacesLabelResponse; index: number };

export function FaceReview({
  tab,
  group,
  faces,
  hasMore,
  onLoadMore,
  edits,
  base,
  headers,
  onClose,
}: {
  tab: FaceTab;
  group: FaceGroup | null;
  faces: readonly PersonFace[];
  hasMore: boolean;
  onLoadMore: () => void;
  edits: FaceEdits;
  base: string;
  headers: Record<string, string>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const size = Math.min(width - 64, 360);
  const [queue, setQueue] = useState<readonly PersonFace[]>(faces);
  const [queuedFrom, setQueuedFrom] = useState(faces);
  const [index, setIndex] = useState(0);
  const [last, setLast] = useState<LastLabel | null>(null);
  const [naming, setNaming] = useState(false);
  const offset = useSharedValue(0);

  if (queuedFrom !== faces) {
    setQueuedFrom(faces);
    setQueue(withNewFaces(queue, faces));
  }

  const face = queue[index] ?? null;
  const answers = answersFor(tab, group);
  const reject = rejectLabel(t, answers, group);
  const done = face === null;

  useEffect(() => {
    if (done && hasMore) onLoadMore();
  }, [done, hasMore, onLoadMore]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  const label = (current: PersonFace, at: number, personName: string) => {
    void edits.label([current.id], personName).then((answer) => {
      if (answer) setLast({ answer, index: at });
    });
  };

  const answer = (kind: ReviewAnswer) => {
    if (!face) return;
    if (kind === "name") {
      setNaming(true);
      return;
    }
    if (kind === "confirm" && answers.confirmAs !== null) label(face, index, answers.confirmAs);
    if (kind === "reject") label(face, index, UNKNOWN_PERSON_NAME);
    if (kind === "restore") void edits.restore([face.id]);
    setIndex((i) => i + 1);
  };

  const swiped = (dx: number) => {
    const kind = swipeAnswer(dx, answers);
    if (kind) answer(kind);
  };

  const swipe = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-24, 24])
    .onUpdate((event) => {
      offset.value = event.translationX;
    })
    .onEnd((event) => {
      offset.value = withSpring(0);
      runOnJS(swiped)(event.translationX);
    });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value }, { rotate: `${Math.max(-8, Math.min(8, offset.value / 25))}deg` }],
  }));

  const undo = () => {
    if (!last) return;
    const target = last;
    setLast(null);
    void edits.undoLabel(target.answer).then((ok) => {
      if (ok) setIndex(target.index);
    });
  };

  const uri = face ? faceImageUrl(base, face) : null;

  return (
    <View
      testID="face-review"
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.background, padding: 16, gap: 16 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable testID="face-review-close" onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("common.close")}>
          <Icon name="close" size={26} color={theme.text} />
        </Pressable>
        <Text testID="face-review-position" style={{ color: theme.muted }}>
          {done ? "" : t("faces.position", { current: index + 1, total: queue.length })}
        </Text>
        <Pressable
          testID="face-review-undo"
          onPress={undo}
          disabled={!last || edits.busy}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityState={{ disabled: !last || edits.busy }}
        >
          <Text style={{ color: last ? theme.brand : theme.muted, fontWeight: "600" }}>{t("faces.undo")}</Text>
        </Pressable>
      </View>

      {done ? (
        <View testID="face-review-done" style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16 }}>
          {hasMore ? (
            <ActivityIndicator color={theme.brand} />
          ) : (
            <>
              <Text style={{ color: theme.text, fontSize: 18, fontWeight: "700" }}>{t("faces.reviewDone")}</Text>
              <Pressable
                testID="face-review-finish"
                onPress={onClose}
                style={{ backgroundColor: theme.brand, borderRadius: 24, paddingHorizontal: 24, paddingVertical: 12 }}
              >
                <Text style={{ color: "#fff", fontWeight: "700" }}>{t("faces.reviewFinish")}</Text>
              </Pressable>
            </>
          )}
        </View>
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16 }}>
          <Text testID="face-review-question" style={{ color: theme.text, fontSize: 20, fontWeight: "700", textAlign: "center" }}>
            {reviewQuestion(t, tab, group)}
          </Text>
          <GestureDetector gesture={swipe}>
            <Animated.View testID="face-review-card" style={cardStyle}>
              <Image
                testID={`face-review-face-${face.id}`}
                style={{ width: size, height: size, borderRadius: 16, backgroundColor: theme.card }}
                source={uri ? { uri, headers } : undefined}
                contentFit="cover"
                cachePolicy="disk"
              />
            </Animated.View>
          </GestureDetector>
          {answers.reject !== null ? (
            <Text style={{ color: theme.muted, fontSize: 12, textAlign: "center" }}>
              {answers.confirmAs !== null ? t("faces.swipeHint") : t("faces.swipeHintSkip")}
            </Text>
          ) : null}
        </View>
      )}

      {done ? null : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10, paddingBottom: 16 }}>
          {reject ? (
            <ReviewButton testID="face-review-reject" icon="close" label={reject} color={REJECT_COLOR} onPress={() => answer("reject")} />
          ) : null}
          {answers.naming ? (
            <ReviewButton testID="face-review-name" icon="edit" label={t("faces.nameIt")} color={theme.text} onPress={() => answer("name")} />
          ) : null}
          <ReviewButton testID="face-review-skip" icon="back" label={t("faces.skip")} color={theme.muted} onPress={() => answer("skip")} flip />
          {answers.confirmAs !== null ? (
            <ReviewButton
              testID="face-review-confirm"
              icon="check"
              label={t("faces.confirm")}
              color={CONFIRM_COLOR}
              onPress={() => answer("confirm")}
            />
          ) : null}
          {answers.restore ? (
            <ReviewButton testID="face-review-restore" icon="restore" label={t("faces.restore")} color={CONFIRM_COLOR} onPress={() => answer("restore")} />
          ) : null}
        </View>
      )}

      <AssignNameSheet
        visible={naming}
        onAssign={(name) => {
          setNaming(false);
          if (face) label(face, index, name);
          setIndex((i) => i + 1);
        }}
        onCancel={() => setNaming(false)}
      />
    </View>
  );
}

function ReviewButton({
  testID,
  icon,
  label,
  color,
  onPress,
  flip,
}: {
  testID: string;
  icon: IconName;
  label: string;
  color: string;
  onPress: () => void;
  flip?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.card,
        paddingHorizontal: 16,
        paddingVertical: 12,
      }}
    >
      <View style={flip ? { transform: [{ scaleX: -1 }] } : undefined}>
        <Icon name={icon} size={18} color={color} />
      </View>
      <Text style={{ color: theme.text, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
