import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, BackHandler, Pressable, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { UNKNOWN_PERSON_NAME, type PersonFace, type SetFacesLabelResponse } from "@librephotos/api-client";
import { Icon, type IconName } from "@/components/Icon";
import { useTheme } from "@/theme";
import { AssignNameSheet } from "./AssignNameSheet";
import { faceImageUrl } from "./faceImage";
import { rejectLabel, reviewQuestion, swipeAnswer, withNewFaces, type QueuedFace, type ReviewAnswer } from "./reviewAnswers";
import { answersFor, type FaceGroup, type FaceTab } from "./faceTabs";
import type { FaceEdits } from "./useFaceEdits";

const CONFIRM_COLOR = "#16a34a";
const REJECT_COLOR = "#dc2626";

type LastLabel = { answer: SetFacesLabelResponse; index: number };
type Naming = { at: number; entry: QueuedFace };

export function FaceReview({
  tab,
  group,
  faces,
  gone,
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
  gone: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  edits: FaceEdits;
  base: string;
  headers: Record<string, string>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = Math.min(width - 64, 360);
  const [queue, setQueue] = useState<readonly QueuedFace[]>(() => withNewFaces([], faces, group));
  const [queuedFrom, setQueuedFrom] = useState(faces);
  const [index, setIndex] = useState(0);
  const [last, setLast] = useState<LastLabel | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  const position = useRef(0);
  const labelSeq = useRef(0);

  if (queuedFrom !== faces) {
    setQueuedFrom(faces);
    setQueue(withNewFaces(queue, faces, group));
  }

  const entry = gone ? null : (queue[index] ?? null);
  const answers = answersFor(tab, entry?.group ?? group);
  const reject = rejectLabel(t, answers, entry?.group ?? group);
  const done = entry === null;

  useEffect(() => {
    if (done && hasMore && !gone) onLoadMore();
  }, [done, hasMore, gone, onLoadMore]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  const moveTo = (at: number) => {
    position.current = at;
    setIndex(at);
  };

  const label = (queued: QueuedFace, at: number, personName: string) => {
    labelSeq.current += 1;
    const seq = labelSeq.current;
    setLast(null);
    void edits.label([queued.face.id], personName).then((answer) => {
      if (answer && seq === labelSeq.current) setLast({ answer, index: at });
    });
  };

  const answer = (kind: ReviewAnswer, at: number) => {
    const queued = queue[at];
    if (!queued || gone || position.current !== at) return;
    const allowed = answersFor(tab, queued.group);
    if (kind === "name") {
      if (allowed.naming) setNaming({ at, entry: queued });
      return;
    }
    if (kind === "confirm") {
      if (allowed.confirmAs === null) return;
      label(queued, at, allowed.confirmAs);
    }
    if (kind === "reject") {
      if (allowed.reject === null) return;
      label(queued, at, UNKNOWN_PERSON_NAME);
    }
    if (kind === "restore") {
      if (!allowed.restore) return;
      void edits.restore([queued.face.id]);
    }
    moveTo(at + 1);
  };

  const named = (name: string) => {
    const pending = naming;
    setNaming(null);
    if (!pending || position.current !== pending.at || queue[pending.at]?.face.id !== pending.entry.face.id) return;
    label(pending.entry, pending.at, name);
    moveTo(pending.at + 1);
  };

  const swiped = (dx: number, at: number) => {
    const queued = queue[at];
    const kind = queued ? swipeAnswer(dx, answersFor(tab, queued.group)) : null;
    if (kind) answer(kind, at);
  };

  const undo = () => {
    if (!last) return;
    const target = last;
    labelSeq.current += 1;
    setLast(null);
    void edits.undoLabel(target.answer).then((ok) => {
      if (ok) moveTo(target.index);
    });
  };

  const uri = entry ? faceImageUrl(base, entry.face) : null;

  return (
    <View
      testID="face-review"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: theme.background,
        padding: 16,
        paddingTop: insets.top + 16,
        paddingBottom: insets.bottom + 16,
        gap: 16,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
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
          <Text
            style={{
              color: last ? theme.brand : theme.muted,
              fontWeight: "600",
            }}
          >
            {t("faces.undo")}
          </Text>
        </Pressable>
      </View>

      {done ? (
        <View
          testID="face-review-done"
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            gap: 16,
          }}
        >
          {hasMore && !gone ? (
            <ActivityIndicator color={theme.brand} />
          ) : (
            <>
              <Text style={{ color: theme.text, fontSize: 18, fontWeight: "700" }}>{t("faces.reviewDone")}</Text>
              <Pressable
                testID="face-review-finish"
                onPress={onClose}
                style={{
                  backgroundColor: theme.brand,
                  borderRadius: 24,
                  paddingHorizontal: 24,
                  paddingVertical: 12,
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "700" }}>{t("faces.reviewFinish")}</Text>
              </Pressable>
            </>
          )}
        </View>
      ) : (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            gap: 16,
          }}
        >
          <Text
            testID="face-review-question"
            style={{
              color: theme.text,
              fontSize: 20,
              fontWeight: "700",
              textAlign: "center",
            }}
          >
            {reviewQuestion(t, tab, entry.group)}
          </Text>
          <SwipeCard at={index} onSwipe={swiped}>
            <Image
              testID={`face-review-face-${entry.face.id}`}
              style={{
                width: size,
                height: size,
                borderRadius: 16,
                backgroundColor: theme.card,
              }}
              source={uri ? { uri, headers } : undefined}
              contentFit="cover"
              cachePolicy="disk"
            />
          </SwipeCard>
          {answers.reject !== null ? (
            <Text style={{ color: theme.muted, fontSize: 12, textAlign: "center" }}>
              {answers.confirmAs !== null ? t("faces.swipeHint") : t("faces.swipeHintSkip")}
            </Text>
          ) : null}
        </View>
      )}

      {done ? null : (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 10,
            paddingBottom: 16,
          }}
        >
          {reject ? (
            <ReviewButton testID="face-review-reject" icon="close" label={reject} color={REJECT_COLOR} onPress={() => answer("reject", index)} />
          ) : null}
          {answers.naming ? (
            <ReviewButton testID="face-review-name" icon="edit" label={t("faces.nameIt")} color={theme.text} onPress={() => answer("name", index)} />
          ) : null}
          <ReviewButton
            testID="face-review-skip"
            icon="back"
            label={t("faces.skip")}
            color={theme.muted}
            onPress={() => answer("skip", index)}
            flip
          />
          {answers.confirmAs !== null ? (
            <ReviewButton
              testID="face-review-confirm"
              icon="check"
              label={t("faces.confirm")}
              color={CONFIRM_COLOR}
              onPress={() => answer("confirm", index)}
            />
          ) : null}
          {answers.restore ? (
            <ReviewButton
              testID="face-review-restore"
              icon="restore"
              label={t("faces.restore")}
              color={CONFIRM_COLOR}
              onPress={() => answer("restore", index)}
            />
          ) : null}
        </View>
      )}

      <AssignNameSheet visible={naming !== null} onAssign={named} onCancel={() => setNaming(null)} />
    </View>
  );
}

function SwipeCard({ at, onSwipe, children }: { at: number; onSwipe: (dx: number, at: number) => void; children: ReactNode }) {
  const offset = useSharedValue(0);
  const swipe = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-24, 24])
    .onUpdate((event) => {
      offset.value = event.translationX;
    })
    .onEnd((event) => {
      offset.value = withSpring(0);
      runOnJS(onSwipe)(event.translationX, at);
    });
  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value }, { rotate: `${Math.max(-8, Math.min(8, offset.value / 25))}deg` }],
  }));
  return (
    <GestureDetector gesture={swipe}>
      <Animated.View testID="face-review-card" style={cardStyle}>
        {children}
      </Animated.View>
    </GestureDetector>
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
