import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { QueryClient } from "@tanstack/react-query";
import { addDatabaseChangeListener } from "expo-sqlite";
import { runMigrations, type AppDatabase } from "@librephotos/local-db";
import { isScrolling } from "@/sync/activity";
import { useTheme } from "@/theme";
import { prefetchTimeline } from "@/features/timeline/useMirrorTimeline";
import { useTimelineFilterStore } from "@/features/timeline/timelineFilter";
import { resumeStoredSession, tellServerLoggedOut } from "@/features/auth/session";
import { apiClient } from "@/lib/apiClient";
import { useAuthStore } from "@/stores/auth";
import { retryParkedOutbox } from "@/mutations/outbox";
import { openDb } from "./client";
import { createLiveQueryClient, DbProvider, type DbChangeSubscribe } from "./provider";

const subscribe: DbChangeSubscribe = (listener) => {
  const sub = addDatabaseChangeListener((event) => listener(event.tableName));
  return () => sub.remove();
};

const WARM_UP_BUDGET_MS = 1_500;

type Ready = { db: AppDatabase; queries: QueryClient };

type Gate = { kind: "opening" } | { kind: "failed" } | ({ kind: "ready" } & Ready);

async function checkSession(db: AppDatabase): Promise<void> {
  try {
    const resumed = await resumeStoredSession(db, (refresh) => tellServerLoggedOut(apiClient, refresh));
    if (resumed === "loggedOut") useAuthStore.getState().onLoggedOutLocally();
    if (resumed === "loggedOutNotTold") useAuthStore.getState().onLoggedOutLocally("serverNotTold");
    if (resumed === "logoutUnfinished") useAuthStore.getState().onLoggedOutLocally("dataNotRemoved");
    if (resumed === "logoutStranded") useAuthStore.getState().onLoggedOutLocally("dataLeftBehind");
  } catch (err) {
    console.warn("[db] the local data could not be checked against the session", err);
    useAuthStore.getState().onLoggedOutLocally("dataNotChecked");
  }
}

async function openGate(): Promise<Ready> {
  const { db, executor } = await openDb();
  await runMigrations(executor, {
    onWipe: (err) => console.warn("[db] migration failed, wiping and rebuilding the mirror", err),
  });
  await checkSession(db);
  await retryParkedOutbox(db);
  const queries = createLiveQueryClient();
  const warm = prefetchTimeline(queries, db, useTimelineFilterStore.getState().filter).catch(() => undefined);
  await Promise.race([warm, new Promise((resolve) => setTimeout(resolve, WARM_UP_BUDGET_MS))]);
  return { db, queries };
}

export function DatabaseGate({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [gate, setGate] = useState<Gate>({ kind: "opening" });
  const [opening, setOpening] = useState(0);

  useEffect(() => {
    let active = true;
    openGate().then(
      (ready) => {
        if (active) setGate({ kind: "ready", ...ready });
      },
      (err: unknown) => {
        console.warn("[db] the local database could not be opened", err);
        if (active) setGate({ kind: "failed" });
      }
    );
    return () => {
      active = false;
    };
  }, [opening]);

  const retry = () => {
    setGate({ kind: "opening" });
    setOpening((n) => n + 1);
  };

  if (gate.kind === "failed") {
    return (
      <View
        testID="database-failed"
        style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24, backgroundColor: theme.background }}
      >
        <Text style={{ color: theme.text, textAlign: "center" }}>{t("database.openFailed")}</Text>
        <Pressable
          testID="database-retry"
          onPress={retry}
          style={{ backgroundColor: theme.card, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 24 }}
        >
          <Text style={{ color: theme.brand }}>{t("common.retry")}</Text>
        </Pressable>
      </View>
    );
  }

  if (gate.kind === "opening") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.background }}>
        <ActivityIndicator color={theme.brand} />
      </View>
    );
  }

  return (
    // `defer` holds live-query re-runs back while the user is *scrolling*: a
    // background write must not reflow the list under their finger. Deliberately
    // scroll rather than any touch — a tap that favourites a photo is itself a
    // write, and deferring that flush would leave the user's own action
    // un-reflected. The hub caps the wait, so progress still shows either way.
    <DbProvider db={gate.db} subscribe={subscribe} defer={isScrolling} queries={gate.queries}>
      {children}
    </DbProvider>
  );
}
