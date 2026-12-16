import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { tokenStorage } from "@/lib/tokenStorage";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { makeMockClient, renderWithProviders } from "@/test/test-utils";
import { ApiError } from "@librephotos/api-client";
import { LoginScreen, signInError } from "./LoginScreen";

const mockSecure = new Map<string, string>();

jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockSecure.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockSecure.set(key, value),
  deleteItemAsync: async (key: string) => void mockSecure.delete(key),
}));

function token(claims: object): string {
  return `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("LoginScreen with another server's session still stored", () => {
  const before = { fetch: globalThis.fetch, onLoggedIn: useAuthStore.getState().onLoggedIn };
  const sent: { url: string; authorization: string | null; body: string }[] = [];
  const onLoggedIn = jest.fn<Promise<void>, [string, string, (string | null)?]>(async () => {});
  let answer: () => Response;

  beforeEach(async () => {
    sent.length = 0;
    onLoggedIn.mockClear();
    mockSecure.clear();
    await tokenStorage.setTokens(token({ user_id: 7, exp: 1 }), "refresh-of-a");
    useSettingsStore.getState().setServerUrl("https://a.example");
    useAuthStore.setState({ onLoggedIn });
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      sent.push({
        url: String(input),
        authorization: new Headers(init?.headers).get("Authorization"),
        body: typeof init?.body === "string" ? init.body : "",
      });
      return answer();
    }) as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = before.fetch;
    act(() => {
      useAuthStore.setState({ onLoggedIn: before.onLoggedIn });
      useSettingsStore.setState({ serverUrl: null });
    });
  });

  function signIns() {
    const lookups = sent.filter((request) => request.url.endsWith("/api/auth/sso/config/"));
    expect(lookups.every((request) => request.authorization === null && request.body === "")).toBe(true);
    return sent.filter((request) => !lookups.includes(request));
  }

  function submit() {
    const screen = renderWithProviders(<LoginScreen />, makeMockClient(async () => json({}, 500)));
    fireEvent.changeText(screen.getByTestId("login-server"), "b.example/");
    fireEvent.changeText(screen.getByTestId("login-username"), "ada");
    fireEvent.changeText(screen.getByTestId("login-password"), "pw");
    fireEvent.press(screen.getByTestId("login-submit"));
    return screen;
  }

  it("sends the typed server only the credentials, and moves there once it accepts them", async () => {
    answer = () => json({ access: "access-b", refresh: "refresh-b" }, 200);
    submit();

    await waitFor(() => expect(onLoggedIn).toHaveBeenCalledWith("access-b", "refresh-b", "https://b.example"));

    expect(signIns()).toEqual([
      {
        url: "https://b.example/api/auth/token/obtain/",
        authorization: null,
        body: JSON.stringify({ username: "ada", password: "pw" }),
      },
    ]);
  });

  it("asks the typed server, without a session, to email a reset link", async () => {
    answer = () => json({ status: true, message: "sent" }, 200);
    const screen = renderWithProviders(<LoginScreen />, makeMockClient(async () => json({}, 500)));
    fireEvent.changeText(screen.getByTestId("login-server"), "b.example/");
    fireEvent.press(screen.getByTestId("login-forgot"));
    fireEvent.changeText(screen.getByTestId("login-forgot-email"), "ada@example.com");
    fireEvent.press(screen.getByTestId("login-forgot-send"));

    await waitFor(() => expect(screen.getByTestId("login-forgot-sent")).toBeTruthy());
    expect(signIns()).toEqual([
      { url: "https://b.example/api/auth/password/reset/", authorization: null, body: JSON.stringify({ email: "ada@example.com" }) },
    ]);
    expect(onLoggedIn).not.toHaveBeenCalled();
  });

  it("stays with the old server when the typed one refuses", async () => {
    answer = () => json({ detail: "No active account" }, 401);
    const screen = submit();

    await waitFor(() => expect(screen.getByTestId("login-error")).toHaveTextContent("Wrong name or password."));

    expect(signIns().map((request) => request.url)).toEqual(["https://b.example/api/auth/token/obtain/"]);
    expect(useSettingsStore.getState().serverUrl).toBe("https://a.example");
    expect(await tokenStorage.getRefreshToken()).toBe("refresh-of-a");
    expect(onLoggedIn).not.toHaveBeenCalled();
  });
});

describe("LoginScreen", () => {
  it("renders the server-URL-first login form", () => {
    const client = makeMockClient(async () => new Response("{}", { status: 200 }));
    const { getByTestId } = renderWithProviders(<LoginScreen />, client);

    // Server URL field comes first (self-hosted).
    expect(getByTestId("login-title")).toBeTruthy();
    expect(getByTestId("login-server")).toBeTruthy();
    expect(getByTestId("login-username")).toBeTruthy();
    expect(getByTestId("login-password")).toBeTruthy();
    expect(getByTestId("login-submit")).toBeTruthy();
  });

  it("starts from the server the app used last", () => {
    act(() => useSettingsStore.getState().setServerUrl("https://photos.example"));
    const client = makeMockClient(async () => new Response("{}", { status: 200 }));
    const { getByTestId } = renderWithProviders(<LoginScreen />, client);
    expect(getByTestId("login-server").props.value).toBe("https://photos.example");
    act(() => useSettingsStore.setState({ serverUrl: null }));
  });

  it("shows and hides the password", () => {
    const client = makeMockClient(async () => new Response("{}", { status: 200 }));
    const { getByTestId } = renderWithProviders(<LoginScreen />, client);
    expect(getByTestId("login-password").props.secureTextEntry).toBe(true);
    fireEvent.press(getByTestId("login-password-toggle"));
    expect(getByTestId("login-password").props.secureTextEntry).toBe(false);
    fireEvent.press(getByTestId("login-password-toggle"));
    expect(getByTestId("login-password").props.secureTextEntry).toBe(true);
  });
});

describe("signInError", () => {
  it("tells a wrong password apart from a server that is not there", () => {
    expect(signInError(new ApiError(401, "/auth/token/obtain/", "refused"))).toBe("login.wrongCredentials");
    expect(signInError(new ApiError(404, "/auth/token/obtain/", "missing"))).toBe("login.notLibrePhotos");
    expect(signInError(new ApiError(502, "/auth/token/obtain/", "bad gateway"))).toBe("login.unreachable");
    expect(signInError(new TypeError("Network request failed"))).toBe("login.unreachable");
  });
});
