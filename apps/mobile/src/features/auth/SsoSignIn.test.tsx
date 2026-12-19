import { createHash } from "node:crypto";
import { fireEvent, waitFor } from "@testing-library/react-native";
import * as WebBrowser from "expo-web-browser";
import { z } from "zod";
import { parseJson } from "@/lib/guards";
import { makeMockClient, renderWithProviders } from "@/test/test-utils";
import { SsoSignIn } from "./SsoSignIn";
import { answerOf, newVerifier } from "./sso";

jest.mock("expo-crypto", () => {
  const nodeCrypto = jest.requireActual<typeof import("node:crypto")>("node:crypto");
  return {
    CryptoDigestAlgorithm: { SHA256: "SHA-256" },
    CryptoEncoding: { BASE64: "base64" },
    getRandomBytes: (count: number) => new Uint8Array(nodeCrypto.randomBytes(count)),
    digestStringAsync: async (_algorithm: string, data: string) =>
      nodeCrypto.createHash("sha256").update(data).digest("base64"),
  };
});

jest.mock("expo-web-browser", () => ({ openAuthSessionAsync: jest.fn(), WebBrowserResultType: { CANCEL: "cancel" } }));

jest.mock("expo-linking", () => ({
  createURL: (path: string) => `librephotos://${path}`,
}));

const openAuthSession = jest.mocked(WebBrowser.openAuthSessionAsync);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const CONFIG = {
  enabled: true,
  label: "Sign in with Authentik",
  providers: [{ id: "authentik", name: "Authentik", login_url: "/api/accounts/oidc/authentik/login/" }],
};

describe("SsoSignIn", () => {
  const before = globalThis.fetch;
  const sent: { url: string; body: string }[] = [];
  const onSignedIn = jest.fn<Promise<void>, [string, string, string]>(async () => {});
  let config: unknown;

  beforeEach(() => {
    sent.length = 0;
    onSignedIn.mockClear();
    openAuthSession.mockReset();
    config = CONFIG;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      sent.push({ url, body: typeof init?.body === "string" ? init.body : "" });
      if (url.endsWith("/api/auth/sso/config/")) return json(config);
      if (url.endsWith("/api/auth/sso/mobile/token/")) return json({ access: "access-b", refresh: "refresh-b" });
      return json({}, 404);
    }) as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = before;
  });

  function render(server = "b.example/") {
    return renderWithProviders(
      <SsoSignIn server={server} onSignedIn={onSignedIn} />,
      makeMockClient(async () => json({}, 500))
    );
  }

  it("shows nothing while the server has single sign-on off", async () => {
    config = { enabled: false, label: "", providers: [] };
    const screen = render();

    await waitFor(() => expect(sent.length).toBe(1), { timeout: 2000 });
    expect(screen.queryByTestId("sso-sign-in")).toBeNull();
  });

  it("asks nothing before a server is typed", async () => {
    const screen = render("");

    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(sent).toEqual([]);
    expect(screen.queryByTestId("sso-sign-in")).toBeNull();
  });

  it("signs in at the server it started on with the code and its own verifier", async () => {
    openAuthSession.mockImplementation(async (url) => {
      const start = new URL(url);
      expect(`${start.origin}${start.pathname}`).toBe("https://b.example/api/auth/sso/mobile/start/authentik/");
      expect(start.searchParams.get("redirect_uri")).toBe("librephotos://login");
      return { type: "success", url: "librephotos://login?code=the-code" };
    });
    const screen = render();

    fireEvent.press(await screen.findByText("Sign in with Authentik", {}, { timeout: 2000 }));

    await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith("access-b", "refresh-b", "https://b.example"));
    const challenge = new URL(String(openAuthSession.mock.calls[0]?.[0])).searchParams.get("code_challenge");
    const exchange = sent.find((request) => request.url === "https://b.example/api/auth/sso/mobile/token/");
    const body = new Map(Object.entries(z.record(z.string(), z.string()).parse(parseJson(exchange?.body ?? "{}"))));
    expect(body.get("code")).toBe("the-code");
    expect(createHash("sha256").update(body.get("code_verifier") ?? "").digest("base64url")).toBe(challenge);
  });

  it("names the reason the server refused", async () => {
    openAuthSession.mockResolvedValue({ type: "success", url: "librephotos://login?sso_error=signup_disabled" });
    const screen = render();

    fireEvent.press(await screen.findByTestId("sso-provider-authentik", {}, { timeout: 2000 }));

    await waitFor(() => expect(screen.getByTestId("sso-error")).toBeTruthy());
    expect(screen.getByText(/not known to LibrePhotos/)).toBeTruthy();
    expect(onSignedIn).not.toHaveBeenCalled();
    expect(sent.some((request) => request.url.endsWith("/mobile/token/"))).toBe(false);
  });

  it("shows the app address to allow after a sign-in that was closed", async () => {
    openAuthSession.mockResolvedValue({ type: WebBrowser.WebBrowserResultType.CANCEL });
    const screen = render();

    fireEvent.press(await screen.findByTestId("sso-provider-authentik", {}, { timeout: 2000 }));

    await waitFor(() => expect(screen.getByTestId("sso-cancelled")).toBeTruthy());
    expect(screen.getByText(/librephotos:\/\/login/)).toBeTruthy();
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it("names each provider when there are several", async () => {
    config = {
      ...CONFIG,
      providers: [...CONFIG.providers, { id: "keycloak", name: "Keycloak", login_url: "/x/" }],
    };
    const screen = render();

    expect(await screen.findByText("Keycloak", {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByText("Authentik")).toBeTruthy();
  });
});

describe("sso helpers", () => {
  it("makes a verifier whose challenge is its base64url SHA-256", async () => {
    const { verifier, challenge } = await newVerifier();

    expect(verifier).toMatch(/^[0-9a-f]{64}$/);
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
  });

  it("reads the code, the reason, or neither from the return address", () => {
    expect(answerOf("librephotos://login?code=abc")).toEqual({ code: "abc" });
    expect(answerOf("librephotos://login?sso_error=provider_error&code=abc")).toEqual({ reason: "provider_error" });
    expect(answerOf("librephotos://login")).toEqual({ reason: "not_authenticated" });
    expect(answerOf("exp://10.0.0.2:8081/--/login?code=a%2Bb#x")).toEqual({ code: "a+b" });
  });
});
