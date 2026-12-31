import { useCallback, useMemo, useState } from "react";
import { Alert, FlatList, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import type { Href } from "expo-router";
import { endpoints, mediaHeaders, UNKNOWN_PERSON_NAME, useApiClient, type PersonFace } from "@librephotos/api-client";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { useToastStore } from "@/stores/toasts";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Icon } from "@/components/Icon";
import { Skeleton } from "@/components/Skeleton";
import { useTheme } from "@/theme";
import { faceImageUrl } from "./faceImage";
import { AssignNameSheet } from "./AssignNameSheet";
import { FaceReview } from "./FaceReview";
import { rejectLabel } from "./reviewAnswers";
import { answersFor, FACE_TABS, isNameless, type FaceAnswers, type FaceGroup, type FaceTab } from "./faceTabs";
import { useFaceEdits } from "./useFaceEdits";
import { useFaceGroups, useFacePages, useFacesReviewCount, useFaceTabCounts, useSharedNameCards, useSharedNameFaces } from "./useFaceList";
import { SharedNameHeader, SharedOutcomeBar } from "./SharedNameCard";
import { pickedCard, sharedAnswers, shownName, type SharedCard } from "./sharedNames";
import { useSharedNameAnswers } from "./useSharedNameAnswers";

const CONFIRM_COLOR = "#16a34a";
const GRID_PADDING = 8;
const TILE_PADDING = 4;
const REJECT_COLOR = "#dc2626";

const TAB_LABEL_KEYS: Record<FaceTab, string> = {
  inferred: "faces.inferred",
  unknown: "faces.unknown",
  labeled: "faces.labeled",
  deleted: "faces.deletedTab",
};

const NO_FACES: readonly PersonFace[] = [];
const NO_CARDS: readonly SharedCard[] = [];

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
  fallback = "/profile",
}: {
  initialTab?: FaceTab;
  initialPerson?: number | null;
  fallback?: Href;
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
  const [sharedPick, setSharedPick] = useState<number | null>(null);

  const reviewCount = useFacesReviewCount(isOnline);
  const tabCounts = useFaceTabCounts(isOnline);
  const { width } = useWindowDimensions();
  const tileWidth = Math.floor((width - GRID_PADDING * 2) / 3);
  const { groups, isLoading: groupsLoading } = useFaceGroups(tab, isOnline);
  const loadedCards = useSharedNameCards(isOnline && tab === "inferred");
  const cards = tab === "inferred" ? loadedCards : NO_CARDS;
  const shared = useSharedNameAnswers(edits.refresh);
  const personPicked = personByTab[tab] !== undefined && (groupsLoading || groups.some((g) => g.id === personByTab[tab]));
  const card = pickedCard(cards, sharedPick, personPicked);
  const cardName = card ? shownName(card, shared.memory) : "";
  const group: FaceGroup | null =
    tab === "unknown" || card ? null : (groups.find((g) => g.id === personByTab[tab]) ?? groups[0] ?? null);
  const personPages = useFacePages(tab, group?.id ?? null, isOnline && card === null);
  const sharedPages = useSharedNameFaces(card?.id ?? null, isOnline);
  const pages = card ? sharedPages : personPages;
  const faces = pages.faces;
  const answers = card ? sharedAnswers(cardName) : answersFor(tab, group);
  const busy = edits.busy || shared.busy;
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
    setSharedPick(null);
    setPersonByTab((prev) => ({ ...prev, [tab]: id }));
    clearSelection();
  };

  const pickShared = (id: number) => {
    setSharedPick(id);
    clearSelection();
  };

  const takeSelected = () => {
    const ids = [...selected];
    clearSelection();
    return ids;
  };

  const labelSelected = (personName: string) => {
    void edits.label(takeSelected(), personName);
  };

  const loadedIds = faces.map((f) => f.id);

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

  const showGroups = tab !== "unknown" && (groups.length > 0 || cards.length > 0);
  const loading = groupsLoading || pages.isLoading;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={t("faces.title")}
        fallback={fallback}
        testID="faces"
        right={
          <Pressable
            testID="faces-train"
            onPress={() => void train()}
            disabled={training || !isOnline}
            accessibilityRole="button"
            accessibilityLabel={t("faces.train")}
            hitSlop={8}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: training ? 0.5 : 1 }}
          >
            <Icon name="scanFaces" size={24} color={isOnline ? theme.text : theme.muted} />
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
            <Text numberOfLines={1} style={{ flexShrink: 1, color: tab === key ? theme.text : theme.muted, fontWeight: "600", fontSize: 13 }}>
              {t(TAB_LABEL_KEYS[key])}
            </Text>
            {key === "inferred" && reviewCount ? (
              <View testID="faces-review-count" style={{ backgroundColor: theme.brand, borderRadius: 9, minWidth: 18, paddingHorizontal: 5, alignItems: "center" }}>
                <Text style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}>{reviewCount > 999 ? "999+" : reviewCount}</Text>
              </View>
            ) : key !== "inferred" && tabCounts[key] !== undefined ? (
              <Text testID={`faces-tab-count-${key}`} style={{ color: theme.muted, fontSize: 12 }}>
                {tabCounts[key]}
              </Text>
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
                {cards.map((c) => (
                  <Pressable
                    key={`shared-${c.id}`}
                    testID={`faces-shared-${c.id}`}
                    onPress={() => pickShared(c.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: c.id === card?.id }}
                    style={{
                      borderRadius: 16,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      backgroundColor: c.id === card?.id ? theme.brand : theme.card,
                    }}
                  >
                    <Text style={{ color: c.id === card?.id ? "#fff" : theme.text, fontWeight: "600", fontSize: 13 }}>
                      {`${t("faces.shared.question", { name: shownName(c, shared.memory) })} · ${c.face_count}`}
                    </Text>
                  </Pressable>
                ))}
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
                      {isNameless(g) ? t("faces.faceCount", { count: g.face_count }) : `${g.name} · ${g.face_count}`}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}

          {card ? (
            <SharedNameHeader
              card={card}
              name={cardName}
              count={card.face_count}
              ready={faces.length > 0}
              busy={busy}
              allSelected={faces.length > 0 && faces.every((f) => selected.has(f.id))}
              onRename={() => shared.rename(card, loadedIds)}
              onYes={() => shared.accept(card, loadedIds)}
              onNo={() => shared.reject(card, loadedIds)}
              onSelectAll={() =>
                setSelected(faces.every((f) => selected.has(f.id)) ? new Set() : new Set(loadedIds))
              }
            />
          ) : faces.length > 0 ? (
            <GroupHeader
              group={group}
              count={group?.face_count ?? tabCounts.unknown ?? faces.length}
              naming={answers.naming && group !== null && isNameless(group)}
              allSelected={faces.every((f) => selected.has(f.id))}
              onName={() => {
                setSelected(new Set(faces.map((f) => f.id)));
                setAssigning(true);
              }}
              onSelectAll={() =>
                setSelected(faces.every((f) => selected.has(f.id)) ? new Set() : new Set(faces.map((f) => f.id)))
              }
              onReview={() => {
                clearSelection();
                if (group) setPersonByTab((prev) => ({ ...prev, [tab]: group.id }));
                setReview({ group });
              }}
            />
          ) : null}

          {loading ? (
            <View testID="faces-loading" style={{ flex: 1 }}>
              <FacesSkeleton tileWidth={tileWidth} chips={groupsLoading && tab !== "unknown"} />
            </View>
          ) : (
            <FlatList
              testID="faces-grid"
              data={faces}
              numColumns={3}
              keyExtractor={(f) => String(f.id)}
              contentContainerStyle={{ padding: GRID_PADDING, paddingBottom: selected.size > 0 ? 140 : 24 }}
              onEndReached={loadMore}
              onEndReachedThreshold={0.5}
              ListEmptyComponent={
                <View testID="faces-empty" style={{ padding: 32, alignItems: "center" }}>
                  <Text style={{ color: theme.muted }}>{t(EMPTY_KEYS[tab])}</Text>
                </View>
              }
              renderItem={({ item }) => (
                <FaceCard
                  width={tileWidth}
                  face={item}
                  answers={answers}
                  base={base}
                  headers={headers}
                  busy={busy}
                  selected={selected.has(item.id)}
                  onToggle={() => toggleSelect(item.id)}
                  onAccept={() =>
                    card ? shared.accept(card, [item.id]) : answers.confirmAs !== null && void edits.label([item.id], answers.confirmAs)
                  }
                  onReject={() => (card ? shared.reject(card, [item.id]) : void edits.label([item.id], UNKNOWN_PERSON_NAME))}
                />
              )}
            />
          )}
        </>
      )}

      {shared.outcome && selected.size === 0 && isOnline ? (
        <SharedOutcomeBar outcome={shared.outcome} busy={busy} onUndo={shared.undo} />
      ) : null}

      {selected.size > 0 ? (
        <SelectionBar
          count={selected.size}
          answers={answers}
          rejectText={card ? t("faces.notPerson", { name: cardName }) : rejectLabel(t, answers, group)}
          busy={busy}
          onConfirm={() =>
            card ? shared.accept(card, takeSelected()) : answers.confirmAs !== null && labelSelected(answers.confirmAs)
          }
          onReject={() => (card ? shared.reject(card, takeSelected()) : labelSelected(UNKNOWN_PERSON_NAME))}
          onName={() => (card ? shared.rename(card, takeSelected()) : setAssigning(true))}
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

      {shared.naming ? (
        <AssignNameSheet
          visible
          title={t("faces.whoIsThis")}
          initialText={shared.naming.card.name}
          onAssign={shared.named}
          onCancel={shared.cancelNaming}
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

function GroupHeader({
  group,
  count,
  naming,
  allSelected,
  onName,
  onSelectAll,
  onReview,
}: {
  group: FaceGroup | null;
  count: number;
  naming: boolean;
  allSelected: boolean;
  onName: () => void;
  onSelectAll: () => void;
  onReview: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View testID="faces-group-header" style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 6 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: theme.card, alignItems: "center", justifyContent: "center" }}>
        <Icon name="person" size={22} color={theme.muted} />
      </View>
      <View style={{ flex: 1 }}>
        {naming ? (
          <Pressable testID="faces-add-name" accessibilityRole="button" onPress={onName} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ color: theme.brand, fontWeight: "700", fontSize: 16 }}>{t("faces.addName")}</Text>
            <Icon name="edit" size={16} color={theme.brand} />
          </Pressable>
        ) : (
          <Text numberOfLines={1} style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>
            {group && !isNameless(group) ? group.name : t("faces.unknownFaces")}
          </Text>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ color: theme.muted, fontSize: 13 }}>{t("faces.faceCount", { count })}</Text>
          <Text style={{ color: theme.muted, fontSize: 13 }}>·</Text>
          <Pressable testID="faces-review-start" onPress={onReview} hitSlop={8} accessibilityRole="button">
            <Text style={{ color: theme.brand, fontWeight: "600", fontSize: 13 }}>{t("faces.reviewOneByOne")}</Text>
          </Pressable>
        </View>
      </View>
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

function FaceCard({
  width,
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
  width: number;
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
    <View style={{ width, padding: TILE_PADDING }}>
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

const SKELETON_FACES = Array.from({ length: 12 }, (_, i) => i);
const SKELETON_CHIPS = [96, 80, 72, 88];

function FacesSkeleton({ tileWidth, chips }: { tileWidth: number; chips: boolean }) {
  return (
    <View>
      {chips ? (
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
          {SKELETON_CHIPS.map((width) => (
            <Skeleton key={width} width={width} height={30} radius={16} />
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
        <Skeleton width={40} height={40} radius={20} />
        <Skeleton width={120} height={14} radius={4} />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", padding: GRID_PADDING }}>
        {SKELETON_FACES.map((i) => (
          <View key={i} style={{ width: tileWidth, padding: TILE_PADDING }}>
            <Skeleton width="100%" height={tileWidth - TILE_PADDING * 2} />
          </View>
        ))}
      </View>
    </View>
  );
}
