import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { endpoints, mediaHeaders, UNKNOWN_PERSON_NAME, useApiClient, type PersonFace } from "@librephotos/api-client";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { useToastStore } from "@/stores/toasts";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useTheme } from "@/theme";
import { faceImageUrl } from "./faceImage";
import { AssignNameSheet } from "./AssignNameSheet";
import { FaceReview } from "./FaceReview";
import { rejectLabel } from "./reviewAnswers";
import { answersFor, FACE_TABS, type FaceAnswers, type FaceGroup, type FaceTab } from "./faceTabs";
import { useFaceEdits } from "./useFaceEdits";
import { useFaceGroups, useFacePages, useFacesReviewCount } from "./useFaceList";

const CONFIRM_COLOR = "#16a34a";
const REJECT_COLOR = "#dc2626";

const TAB_LABEL_KEYS: Record<FaceTab, string> = {
  inferred: "faces.inferred",
  unknown: "faces.unknown",
  labeled: "faces.labeled",
  deleted: "faces.deletedTab",
};

const NO_FACES: readonly PersonFace[] = [];

type ReviewScope = { group: FaceGroup | null };

const EMPTY_KEYS: Record<FaceTab, string> = {
  inferred: "faces.noInferred",
  unknown: "faces.noUnknown",
  labeled: "faces.noLabeled",
  deleted: "faces.noDeleted",
};

export function FaceTaggingScreen({
  initialTab = "inferred",
  initialPerson = null,
}: {
  initialTab?: FaceTab;
  initialPerson?: number | null;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const token = useAccessToken();
  const base = serverAddress();
  const isOnline = useOnlineStatus();
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const pushToast = useToastStore((s) => s.push);
  const edits = useFaceEdits();

  const [tab, setTab] = useState<FaceTab>(initialTab);
  const [personByTab, setPersonByTab] = useState<Partial<Record<FaceTab, number>>>(
    initialPerson === null ? {} : { [initialTab]: initialPerson }
  );
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assigning, setAssigning] = useState(false);
  const [review, setReview] = useState<ReviewScope | null>(null);
  const [training, setTraining] = useState(false);

  const reviewCount = useFacesReviewCount(isOnline);
  const { groups, isLoading: groupsLoading } = useFaceGroups(tab, isOnline);
  const group: FaceGroup | null =
    tab === "unknown" ? null : (groups.find((g) => g.id === personByTab[tab]) ?? groups[0] ?? null);
  const pages = useFacePages(tab, group?.id ?? null, isOnline);
  const faces = pages.faces;
  const answers = answersFor(tab, group);
  const reviewedGroup = review?.group ?? null;
  const reviewHere = review !== null && reviewedGroup?.id === group?.id;
  const reviewGone =
    reviewedGroup !== null && !groupsLoading && !groups.some((g) => g.id === reviewedGroup.id);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = pages;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const clearSelection = () => setSelected(new Set());

  const train = async () => {
    setTraining(true);
    try {
      const result = await endpoints.trainFaces(client);
      pushToast({ level: "info", message: result.already_running ? t("common.jobAlreadyRunning") : t("faces.trainQueued") });
    } catch {
      pushToast({ level: "error", message: t("common.error") });
    } finally {
      setTraining(false);
    }
  };

  const toggleSelect = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const switchTab = (next: FaceTab) => {
    setTab(next);
    clearSelection();
  };

  const pickPerson = (id: number) => {
    setPersonByTab((prev) => ({ ...prev, [tab]: id }));
    clearSelection();
  };

  const labelSelected = (personName: string) => {
    const ids = [...selected];
    clearSelection();
    void edits.label(ids, personName);
  };

  const confirmDelete = () => {
    const ids = [...selected];
    Alert.alert(t("faces.deleteTitle", { count: ids.length }), t("faces.deleteMessage", { count: ids.length }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("faces.delete"),
        style: "destructive",
        onPress: () => {
          clearSelection();
          void edits.remove(ids);
        },
      },
    ]);
  };

  const restoreSelected = () => {
    const ids = [...selected];
    clearSelection();
    void edits.restore(ids);
  };

  const showGroups = tab !== "unknown" && groups.length > 0;
  const loading = groupsLoading || pages.isLoading;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={t("faces.title")}
        fallback="/profile"
        testID="faces"
        right={
          <Pressable testID="faces-train" onPress={() => void train()} disabled={training || !isOnline} hitSlop={8} style={{ paddingHorizontal: 8 }}>
            <Text style={{ color: isOnline ? theme.brand : theme.muted, fontWeight: "600" }}>{t("faces.train")}</Text>
          </Pressable>
        }
      />

      <View style={{ flexDirection: "row", backgroundColor: theme.card, borderRadius: 10, padding: 4, marginHorizontal: 16, marginVertical: 8 }}>
        {FACE_TABS.map((key) => (
          <Pressable
            key={key}
            testID={`faces-tab-${key}`}
            onPress={() => switchTab(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            style={{
              flex: 1,
              flexDirection: "row",
              justifyContent: "center",
              alignItems: "center",
              gap: 4,
              paddingVertical: 8,
              borderRadius: 8,
              backgroundColor: tab === key ? theme.background : "transparent",
            }}
          >
            <Text numberOfLines={1} style={{ color: tab === key ? theme.text : theme.muted, fontWeight: "600", fontSize: 13 }}>
              {t(TAB_LABEL_KEYS[key])}
            </Text>
            {key === "inferred" && reviewCount ? (
              <View testID="faces-review-count" style={{ backgroundColor: theme.brand, borderRadius: 9, minWidth: 18, paddingHorizontal: 5, alignItems: "center" }}>
                <Text style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}>{reviewCount > 999 ? "999+" : reviewCount}</Text>
              </View>
            ) : null}
          </Pressable>
        ))}
      </View>

      {!isOnline ? (
        <View testID="faces-offline" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
          <Text style={{ color: theme.muted }}>{t("faces.online")}</Text>
        </View>
      ) : (
        <>
          {showGroups ? (
            <View>
              <ScrollView
                horizontal
                testID="faces-people"
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 8 }}
              >
                {groups.map((g) => (
                  <Pressable
                    key={g.id}
                    testID={`faces-person-${g.id}`}
                    onPress={() => pickPerson(g.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: g.id === group?.id }}
                    style={{
                      borderRadius: 16,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      backgroundColor: g.id === group?.id ? theme.brand : theme.card,
                    }}
                  >
                    <Text style={{ color: g.id === group?.id ? "#fff" : theme.text, fontWeight: "600", fontSize: 13 }}>
                      {`${g.name} · ${g.face_count}`}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}

          {faces.length > 0 ? (
            <View style={{ flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 16, paddingBottom: 4 }}>
              <Pressable
                testID="faces-review-start"
                onPress={() => {
                  clearSelection();
                  if (group) setPersonByTab((prev) => ({ ...prev, [tab]: group.id }));
                  setReview({ group });
                }}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={{ color: theme.brand, fontWeight: "700" }}>{t("faces.reviewOneByOne")}</Text>
              </Pressable>
            </View>
          ) : null}

          {loading ? (
            <View testID="faces-loading" style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <ActivityIndicator color={theme.brand} />
            </View>
          ) : (
            <FlatList
              testID="faces-grid"
              data={faces}
              numColumns={3}
              keyExtractor={(f) => String(f.id)}
              contentContainerStyle={{ padding: 8, paddingBottom: selected.size > 0 ? 140 : 24 }}
              onEndReached={loadMore}
              onEndReachedThreshold={0.5}
              ListEmptyComponent={
                <View testID="faces-empty" style={{ padding: 32, alignItems: "center" }}>
                  <Text style={{ color: theme.muted }}>{t(EMPTY_KEYS[tab])}</Text>
                </View>
              }
              renderItem={({ item }) => (
                <FaceCard
                  face={item}
                  answers={answers}
                  base={base}
                  headers={headers}
                  busy={edits.busy}
                  selected={selected.has(item.id)}
                  onToggle={() => toggleSelect(item.id)}
                  onAccept={() => answers.confirmAs !== null && void edits.label([item.id], answers.confirmAs)}
                  onReject={() => void edits.label([item.id], UNKNOWN_PERSON_NAME)}
                />
              )}
            />
          )}
        </>
      )}

      {selected.size > 0 ? (
        <SelectionBar
          count={selected.size}
          answers={answers}
          rejectText={rejectLabel(t, answers, group)}
          busy={edits.busy}
          onConfirm={() => answers.confirmAs !== null && labelSelected(answers.confirmAs)}
          onReject={() => labelSelected(UNKNOWN_PERSON_NAME)}
          onName={() => setAssigning(true)}
          onDelete={confirmDelete}
          onRestore={restoreSelected}
          onClear={clearSelection}
        />
      ) : null}

      {review ? (
        <FaceReview
          tab={tab}
          group={reviewedGroup}
          faces={reviewHere ? faces : NO_FACES}
          gone={reviewGone}
          hasMore={reviewHere && !!hasNextPage}
          onLoadMore={loadMore}
          edits={edits}
          base={base}
          headers={headers}
          onClose={() => setReview(null)}
        />
      ) : null}

      <AssignNameSheet
        visible={assigning}
        onAssign={(name) => {
          setAssigning(false);
          labelSelected(name);
        }}
        onCancel={() => setAssigning(false)}
      />
    </SafeAreaView>
  );
}

function SelectionBar({
  count,
  answers,
  rejectText,
  busy,
  onConfirm,
  onReject,
  onName,
  onDelete,
  onRestore,
  onClear,
}: {
  count: number;
  answers: FaceAnswers;
  rejectText: string | null;
  busy: boolean;
  onConfirm: () => void;
  onReject: () => void;
  onName: () => void;
  onDelete: () => void;
  onRestore: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const actions: { key: string; label: string; onPress: () => void; color?: string }[] = [];
  if (answers.confirmAs !== null) actions.push({ key: "confirm", label: t("faces.confirm"), onPress: onConfirm, color: CONFIRM_COLOR });
  if (rejectText) actions.push({ key: "reject", label: rejectText, onPress: onReject });
  if (answers.naming) actions.push({ key: "assign", label: t("faces.assignName"), onPress: onName });
  if (answers.restore) actions.push({ key: "restore", label: t("faces.restore"), onPress: onRestore, color: CONFIRM_COLOR });
  if (answers.remove) actions.push({ key: "delete", label: t("faces.delete"), onPress: onDelete, color: REJECT_COLOR });

  return (
    <View
      testID="faces-action-bar"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: theme.card,
        borderTopColor: theme.border,
        borderTopWidth: 1,
        padding: 16,
        paddingBottom: 28,
        gap: 12,
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ color: theme.text, fontWeight: "700" }}>{t("faces.selectCount", { count })}</Text>
        <Pressable testID="faces-clear-selection" onPress={onClear} hitSlop={8} accessibilityRole="button">
          <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("common.cancel")}</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {actions.map((action) => (
          <Pressable
            key={action.key}
            testID={`faces-${action.key}`}
            onPress={action.onPress}
            disabled={busy}
            accessibilityRole="button"
            style={{ borderRadius: 8, borderWidth: 1, borderColor: theme.border, paddingHorizontal: 12, paddingVertical: 8, opacity: busy ? 0.5 : 1 }}
          >
            <Text style={{ color: action.color ?? theme.text, fontWeight: "700" }}>{action.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function FaceCard({
  face,
  answers,
  base,
  headers,
  busy,
  selected,
  onToggle,
  onAccept,
  onReject,
}: {
  face: PersonFace;
  answers: FaceAnswers;
  base: string;
  headers: Record<string, string>;
  busy: boolean;
  selected: boolean;
  onToggle: () => void;
  onAccept: () => void;
  onReject: () => void;
}) {
  const theme = useTheme();
  const uri = faceImageUrl(base, face);
  const inline = answers.confirmAs !== null;

  return (
    <View style={{ flex: 1 / 3, padding: 4 }}>
      <Pressable testID={`face-${face.id}`} onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: selected }}>
        <Image
          style={{ width: "100%", aspectRatio: 1, borderRadius: 8, backgroundColor: theme.card, borderWidth: selected ? 3 : 0, borderColor: theme.brand }}
          source={uri ? { uri, headers } : undefined}
          contentFit="cover"
          cachePolicy="disk"
        />
      </Pressable>
      {inline ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 2, paddingHorizontal: 4 }}>
          <Pressable testID={`face-reject-${face.id}`} onPress={onReject} disabled={busy} hitSlop={6}>
            <Text style={{ color: REJECT_COLOR, fontWeight: "700" }}>✗</Text>
          </Pressable>
          <Pressable testID={`face-accept-${face.id}`} onPress={onAccept} disabled={busy} hitSlop={6}>
            <Text style={{ color: CONFIRM_COLOR, fontWeight: "700" }}>✓</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
