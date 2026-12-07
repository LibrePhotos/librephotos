/**
 * The auth endpoints the web and mobile apps share (issue #2347): the request each one sends and
 * the parsed answer, against the backend's answers.
 */
import { describe, expect, it } from "vitest";
import * as endpoints from "../endpoints";
import { ResponseParseError } from "../util/parse";
import { defined } from "./defined";
import ssoConfig from "./fixtures/ssoConfig.json";
import { fakeServer } from "./harness";

describe("logout", () => {
  it("blacklists the refresh token and reads simplejwt's empty answer", async () => {
    const { client, requests } = fakeServer({});
    await expect(endpoints.logout(client, "r1")).resolves.toEqual({});
    expect(defined(requests[0])).toEqual({
      url: "https://demo.example.com/api/auth/token/blacklist/",
      method: "POST",
      body: { refresh: "r1" },
    });
  });

  it("waits for the client's refreshes to settle before it tells the server", async () => {
    const { client, requests } = fakeServer({});
    let settle: () => void = () => undefined;
    const settled = new Promise<void>(resolve => (settle = resolve));
    const logout = endpoints.logout({ ...client, refreshSettled: () => settled }, "r1");
    await Promise.resolve();

    expect(requests).toHaveLength(0);
    settle();
    await logout;
    expect(requests).toHaveLength(1);
  });

  it("cancels the refreshes that did not settle in time, and only then tells the server", async () => {
    const { client, requests } = fakeServer({});
    const order: string[] = [];
    const stuck = {
      ...client,
      refreshSettled: () => new Promise<void>(() => undefined),
      cancelRefreshes: async () => {
        order.push(`cancel, ${requests.length} sent`);
      },
    };
    await endpoints.logout(stuck, "r1", 5);
    expect(order).toEqual(["cancel, 0 sent"]);
    expect(requests).toHaveLength(1);
  });

  it("cancels nothing when the refreshes settle in time", async () => {
    const { client, requests } = fakeServer({});
    let cancelled = false;
    await endpoints.logout(
      {
        ...client,
        refreshSettled: async () => undefined,
        cancelRefreshes: async () => {
          cancelled = true;
        },
      },
      "r1",
      5
    );
    expect(cancelled).toBe(false);
    expect(requests).toHaveLength(1);
  });

  it("leaves a missing refresh token out of the body, as the web always sent it", async () => {
    const { client, requests } = fakeServer({});
    await endpoints.logout(client, undefined);
    expect(defined(requests[0]).body).toEqual({});
  });
});

describe("sign-up and first-time setup", () => {
  it("creates a user and parses the SignupUser answer", async () => {
    const answer = { username: "ann", email: "", first_name: "Ann", last_name: "Lee" };
    const { client, requests } = fakeServer(answer);
    const body = { username: "ann", password: "pw", email: "", first_name: "Ann", last_name: "Lee" };
    await expect(endpoints.signUp(client, body)).resolves.toEqual(answer);
    expect(defined(requests[0])).toEqual({ url: "https://demo.example.com/api/user/", method: "POST", body });
  });

  it("reads whether the instance has an admin yet", async () => {
    const { client, requests } = fakeServer({ isFirstTimeSetup: true, installation: "macos" });
    await expect(endpoints.fetchIsFirstTimeSetup(client)).resolves.toEqual({
      isFirstTimeSetup: true,
      installation: "macos",
    });
    expect(defined(requests[0]).url).toBe("https://demo.example.com/api/firsttimesetup/");
  });

  it("reads and saves the step the setup goes on with", async () => {
    const { client, requests } = fakeServer({ next_step: "library" });
    await expect(endpoints.fetchSetupStep(client)).resolves.toEqual({ next_step: "library" });
    await endpoints.saveSetupStep(client, "library");
    await endpoints.saveSetupStep(client, null);
    const url = "https://demo.example.com/api/firsttimesetup/step/";
    expect(requests.map(request => [request.url, request.method, request.body])).toEqual([
      [url, "GET", undefined],
      [url, "PATCH", { next_step: "library" }],
      [url, "PATCH", { next_step: null }],
    ]);
  });
});

describe("single sign-on config", () => {
  it("parses the login screen's providers", async () => {
    const { client, requests } = fakeServer(ssoConfig);
    const config = await endpoints.fetchSsoConfig(client);
    expect(defined(requests[0]).url).toBe("https://demo.example.com/api/auth/sso/config/");
    expect(config.enabled).toBe(true);
    expect(defined(config.providers[0]).login_url).toBe("/api/accounts/oidc/authentik/login/");
  });

  it("parses SSO switched off", async () => {
    const { client } = fakeServer({ enabled: false, label: "Single sign-on", providers: [] });
    await expect(endpoints.fetchSsoConfig(client)).resolves.toMatchObject({ enabled: false, providers: [] });
  });

  it("builds the mobile start path with the app's address and challenge", () => {
    expect(endpoints.mobileSsoStartPath("my idp", "exp://10.0.0.2:8081/--/login", "abc")).toBe(
      "/auth/sso/mobile/start/my%20idp/?redirect_uri=exp%3A%2F%2F10.0.0.2%3A8081%2F--%2Flogin&code_challenge=abc"
    );
  });

  it("exchanges a mobile code and its verifier for a session", async () => {
    const { client, requests } = fakeServer({ access: "a", refresh: "r" });
    await expect(endpoints.exchangeMobileSsoCode(client, { code: "c", code_verifier: "v" })).resolves.toEqual({
      access: "a",
      refresh: "r",
    });
    expect(defined(requests[0]).url).toBe("https://demo.example.com/api/auth/sso/mobile/token/");
    expect(defined(requests[0]).body).toEqual({ code: "c", code_verifier: "v" });
  });
});

describe("the program on the own computer", () => {
  const root = "https://demo.example.com/api/own-computer/";

  it("reads how to get in", async () => {
    const answer = { here: true, entry: "window", asks: true };
    const { client, requests } = fakeServer(answer);
    await expect(endpoints.fetchOwnComputer(client)).resolves.toEqual(answer);
    expect(defined(requests[0]).url).toBe(root);
  });

  it("asks the program for a window, which answers without a key", async () => {
    const { client, requests } = fakeServer({ answer: "opened" });
    await expect(endpoints.openOwnWindow(client, "password")).resolves.toEqual({ answer: "opened" });
    expect(defined(requests[0])).toEqual({ url: `${root}open/`, method: "POST", body: { page: "password" } });
  });

  it("exchanges the window's key for the tokens of a sign-in", async () => {
    const tokens = { refresh: "r1", access: "a1" };
    const { client, requests } = fakeServer(tokens);
    await expect(endpoints.enterOwnComputer(client, "1.2.3")).resolves.toEqual(tokens);
    expect(defined(requests[0])).toEqual({ url: `${root}enter/`, method: "POST", body: { key: "1.2.3" } });
  });

  it("lets the computer ask each time", async () => {
    const { client, requests } = fakeServer("");
    await endpoints.saveAskEachTime(client, true);
    expect(defined(requests[0])).toEqual({ url: `${root}asking/`, method: "POST", body: { ask: true } });
  });

  it("reads and changes whether other devices can connect", async () => {
    const answer = {
      state: "home_network",
      can_change: true,
      address: "http://192.168.1.20:8000",
      needs_password: false,
    };
    const { client, requests } = fakeServer(answer);
    await expect(endpoints.fetchOtherDevices(client)).resolves.toEqual(answer);
    await endpoints.saveOtherDevices(client, { allow: true, password: "a new one" });
    await endpoints.saveOtherDevices(client, { allow: false });
    expect(requests.map(request => [request.url, request.method, request.body])).toEqual([
      [`${root}devices/`, "GET", undefined],
      [`${root}devices/`, "POST", { allow: true, password: "a new one" }],
      [`${root}devices/`, "POST", { allow: false }],
    ]);
  });
});

describe("password reset", () => {
  const answer = { status: true, message: "If an account exists for that email, a reset link has been sent." };

  it("asks for a reset link by email", async () => {
    const { client, requests } = fakeServer(answer);
    await expect(endpoints.requestPasswordReset(client, "ann@example.com")).resolves.toEqual(answer);
    expect(defined(requests[0])).toEqual({
      url: "https://demo.example.com/api/auth/password/reset/",
      method: "POST",
      body: { email: "ann@example.com" },
    });
  });

  it("confirms a new password with the link's uid and token", async () => {
    const { client, requests } = fakeServer({ status: true, message: "Password has been reset" });
    const body = { uid: "MQ", token: "abc-123", new_password: "a long new password" };
    await endpoints.confirmPasswordReset(client, body);
    expect(defined(requests[0])).toEqual({
      url: "https://demo.example.com/api/auth/password/reset/confirm/",
      method: "POST",
      body,
    });
  });

  it("rejects an answer of another shape as server drift", async () => {
    const { client } = fakeServer({ detail: "ok" });
    await expect(endpoints.requestPasswordReset(client, "ann@example.com")).rejects.toBeInstanceOf(ResponseParseError);
  });
});

describe("token refresh", () => {
  it("trades the refresh token for an access token", async () => {
    const { client, requests } = fakeServer({ access: "a2" });
    await expect(endpoints.refreshAccessToken(client, "r1")).resolves.toEqual({ access: "a2" });
    expect(defined(requests[0])).toEqual({
      url: "https://demo.example.com/api/auth/token/refresh/",
      method: "POST",
      body: { refresh: "r1" },
    });
  });

  it("fails loudly on an answer without an access token", async () => {
    const { client } = fakeServer({ token: "a2" });
    await expect(endpoints.refreshAccessToken(client, "r1")).rejects.toBeInstanceOf(ResponseParseError);
  });
});
