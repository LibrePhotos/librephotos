import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { tokenStorage } from "@/lib/tokenStorage";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useSessionBootstrap } from "./useSessionBootstrap";

jest.mock("@/features/auth/session", () => ({ userIdOf: () => 7 }));
jest.mock("@/lib/tokenStorage", () => ({
  serverStorage: { get: async () => null },
  tokenStorage: { getAccessToken: jest.fn(async () => "access"), getRefreshToken: jest.fn(async () => "refresh") },
}));

describe("restoring the session at start", () => {
  let become: (state: AppStateStatus) => Promise<void>;
  let state: jest.SpyInstance;
  beforeEach(() => {
    useAuthStore.setState({ status: "unknown", userId: null, notice: null });
    useSettingsStore.setState({ serverUrl: "https://a.example" });
    const listen = jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: () => undefined });
    become = async (next) => {
      Object.defineProperty(AppState, "currentState", { value: next, configurable: true });
      await act(async () => {
        for (const [, onChange] of listen.mock.calls) onChange(next);
      });
    };
    state = listen;
  });
  afterEach(() => state.mockRestore());

  const start = async (appState: AppStateStatus) => {
    Object.defineProperty(AppState, "currentState", { value: appState, configurable: true });
    renderHook(() => useSessionBootstrap());
    await act(async () => undefined);
  };

  it("restores the stored session", async () => {
    await start("active");
    expect(useAuthStore.getState()).toMatchObject({ status: "authenticated", userId: 7 });
  });

  it("tries again when the app is opened after a start in the background with a locked keychain", async () => {
    jest.mocked(tokenStorage.getRefreshToken).mockRejectedValueOnce(new Error("keychain locked"));
    await start("background");
    expect(useAuthStore.getState().status).toBe("unknown");

    await become("active");
    expect(useAuthStore.getState()).toMatchObject({ status: "authenticated", userId: 7 });
  });

  it("shows the login screen with a reason, not a spinner forever, when the keychain cannot be read in the open app", async () => {
    jest.mocked(tokenStorage.getRefreshToken).mockRejectedValueOnce(new Error("keychain broken"));
    await start("active");
    expect(useAuthStore.getState()).toMatchObject({ status: "unauthenticated", notice: "dataNotChecked" });
  });
});
