import { describe, expect, it, vi } from "vitest";
import { challengeOf, newVerifier, randomToken, ssoErrorText } from "./sso";

vi.mock("../ipc", () => ({ inTauri: false, remoteMediaUrl: (src: string) => `lpview-remote:${src}` }));

describe("desktop single sign-on", () => {
  it("makes the PKCE challenge the server checks: base64url SHA-256 without padding", async () => {
    expect(await challengeOf("v".repeat(43))).toBe("7w_YNF9DSfIdPf_pRjSq646_kPr-2-o9NAl16JGghdM");
    const { verifier, challenge } = await newVerifier();
    expect(verifier).toMatch(/^[0-9a-f]{64}$/);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken(24)).toMatch(/^[0-9a-f]{48}$/);
    expect(randomToken(24)).not.toBe(randomToken(24));
  });

  it("says why the server refused, in the web's words", () => {
    expect(ssoErrorText("signup_disabled")).toContain("not known to LibrePhotos");
    expect(ssoErrorText("something new")).toBe("Single sign-on failed. Please try again or use your password.");
  });
});

describe("the account shown", () => {
  it("names the user like the web and proxies only the server's avatar", { timeout: 30_000 }, async () => {
    const { avatarSource, displayName } = await import("../library/account");
    expect(displayName({ username: "ana", first_name: "Ana", last_name: "Lima" })).toBe("Ana Lima");
    expect(displayName({ username: "ana", first_name: "", last_name: "" })).toBe("ana");
    expect(avatarSource("http://h:8000", "/media/avatars/me.jpg")).toBe("lpview-remote:http://h:8000/media/avatars/me.jpg");
    expect(avatarSource("http://h:8000/", "http://h:8000/media/avatars/me.jpg")).toBe(
      "lpview-remote:http://h:8000/media/avatars/me.jpg",
    );
    expect(avatarSource("http://h:8000", "http://evil/media/avatars/me.jpg")).toBeNull();
    expect(avatarSource("http://h:8000", null)).toBeNull();
  });

  it("labels the SSO buttons like the web and asks before a log-out stops uploads", { timeout: 30_000 }, async () => {
    const { ssoButtonLabel, unfinishedUploads } = await import("../library/account");
    const one = { url: "h", label: "Sign in with Keycloak", providers: [{ id: "k", name: "Keycloak" }] };
    expect(ssoButtonLabel(one, { name: "Keycloak" })).toBe("Sign in with Keycloak");
    expect(ssoButtonLabel({ ...one, label: "" }, { name: "Keycloak" })).toBe("Sign in with SSO");
    const two = { ...one, providers: [...one.providers, { id: "a", name: "Authentik" }] };
    expect(ssoButtonLabel(two, { name: "Authentik" })).toBe("Authentik");
    const counts = { total: 9, unknown: 0, present: 2, absent: 6, uploading: 1, failed: 0, refused: 0, wanted: 7, pendingBytes: 0 };
    expect(unfinishedUploads({ uploads: [], counts })).toBe(0);
    expect(unfinishedUploads({ uploads: [{ name: "a", sent: 0, total: 1 }], counts })).toBe(7);
  });
});
