import { Text } from "react-native";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { I18nextProvider } from "react-i18next";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import type { SqlExecutor } from "@librephotos/local-db";
import i18n from "@/i18n";
import { resumeStoredSession } from "@/features/auth/session";
import { useAuthStore } from "@/stores/auth";
import { DatabaseGate } from "./DatabaseGate";

type Opened = { db: TestDb["db"]; executor: SqlExecutor };

const mockOpen: { next: (() => Promise<Opened>)[] } = { next: [] };

jest.mock("./client", () => ({
  openDb: async () => {
    const step = mockOpen.next.shift();
    if (!step) throw new Error("no database prepared");
    return await step();
  },
}));
jest.mock("expo-sqlite", () => ({ addDatabaseChangeListener: () => ({ remove: () => undefined }) }));
jest.mock("@/features/timeline/useMirrorTimeline", () => ({ prefetchTimeline: async () => undefined }));
jest.mock("@/features/auth/session", () => ({ resumeStoredSession: jest.fn(async () => "entered") }));

const brokenExecutor: SqlExecutor = {
  exec: async () => Promise.reject(new Error("disk full")),
  batch: async () => Promise.reject(new Error("disk full")),
};

function gate() {
  return render(
    <I18nextProvider i18n={i18n}>
      <DatabaseGate>
        <Text testID="app">app</Text>
      </DatabaseGate>
    </I18nextProvider>
  );
}

describe("DatabaseGate", () => {
  let t: TestDb;
  let warn: jest.SpyInstance;
  beforeEach(() => {
    t = createTestDb();
    mockOpen.next = [];
    warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    useAuthStore.setState({ status: "authenticated", userId: 7, notice: null });
    jest.mocked(resumeStoredSession).mockClear();
  });
  afterEach(() => {
    warn.mockRestore();
    t.close();
  });

  it("shows an error with Retry when the database cannot be opened, and opens it on Retry", async () => {
    mockOpen.next = [async () => Promise.reject(new Error("disk full")), async () => ({ db: t.db, executor: t.executor })];

    const view = gate();

    await waitFor(() => expect(view.getByTestId("database-failed")).toBeTruthy());
    fireEvent.press(view.getByTestId("database-retry"));
    await waitFor(() => expect(view.getByTestId("app")).toBeTruthy());
    expect(resumeStoredSession).toHaveBeenCalledTimes(1);
  });

  it("shows the error, not the spinner, when the migration and its rebuild both fail", async () => {
    mockOpen.next = [async () => ({ db: t.db, executor: brokenExecutor })];

    const view = gate();

    await waitFor(() => expect(view.getByTestId("database-failed")).toBeTruthy());
    expect(resumeStoredSession).not.toHaveBeenCalled();
  });

  it("signs out and still reaches the app when the session check fails", async () => {
    mockOpen.next = [async () => ({ db: t.db, executor: t.executor })];
    jest.mocked(resumeStoredSession).mockRejectedValueOnce(new Error("keychain locked"));

    const view = gate();

    await waitFor(() => expect(view.getByTestId("app")).toBeTruthy());
    expect(useAuthStore.getState()).toMatchObject({ status: "unauthenticated", notice: "dataNotChecked" });
  });

  it("does not promise a retry after a start-up logout that could not be marked", async () => {
    mockOpen.next = [async () => ({ db: t.db, executor: t.executor })];
    jest.mocked(resumeStoredSession).mockResolvedValueOnce("logoutStranded");

    const view = gate();

    await waitFor(() => expect(view.getByTestId("app")).toBeTruthy());
    expect(useAuthStore.getState()).toMatchObject({ status: "unauthenticated", notice: "dataLeftBehind" });
  });

  it("says the server was not told when a start finished a logout without reaching it", async () => {
    mockOpen.next = [async () => ({ db: t.db, executor: t.executor })];
    jest.mocked(resumeStoredSession).mockResolvedValueOnce("loggedOutNotTold");

    const view = gate();

    await waitFor(() => expect(view.getByTestId("app")).toBeTruthy());
    expect(useAuthStore.getState()).toMatchObject({ status: "unauthenticated", notice: "serverNotTold" });
  });
});
