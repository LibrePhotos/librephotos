import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { endpoints } from "@librephotos/api-client";
import { signInClient } from "@/lib/apiClient";

export const SSO_RETURN_PATH = "login";

export type SsoResult =
  | { kind: "signedIn"; serverUrl: string; access: string; refresh: string }
  | { kind: "refused"; reason: string }
  | { kind: "cancelled"; returnUrl: string };

type Answer = { code: string } | { reason: string };

function base64Url(base64: string): string {
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function newVerifier(): Promise<{ verifier: string; challenge: string }> {
  const bytes = Crypto.getRandomBytes(32);
  const verifier = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.BASE64,
  });
  return { verifier, challenge: base64Url(digest) };
}

function decoded(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return "";
  }
}

function queryOf(url: string): Map<string, string> {
  const query = url.split("#")[0]?.split("?")[1] ?? "";
  const params = new Map<string, string>();
  for (const pair of query.split("&")) {
    const [key = "", value = ""] = pair.split("=");
    if (key !== "" && !params.has(decoded(key))) params.set(decoded(key), decoded(value));
  }
  return params;
}

export function answerOf(url: string): Answer {
  const params = queryOf(url);
  const reason = params.get("sso_error");
  if (reason) return { reason };
  const code = params.get("code");
  if (code) return { code };
  return { reason: "not_authenticated" };
}

export function ssoReturnUrl(): string {
  return Linking.createURL(SSO_RETURN_PATH);
}

export async function signInWithSso(serverUrl: string, providerId: string): Promise<SsoResult> {
  const { verifier, challenge } = await newVerifier();
  const returnUrl = ssoReturnUrl();
  const start = `${serverUrl}/api${endpoints.mobileSsoStartPath(providerId, returnUrl, challenge)}`;
  const result = await WebBrowser.openAuthSessionAsync(start, returnUrl);
  if (result.type !== "success") return { kind: "cancelled", returnUrl };
  const answer = answerOf(result.url);
  if ("reason" in answer) return { kind: "refused", reason: answer.reason };
  const tokens = await endpoints.exchangeMobileSsoCode(signInClient(serverUrl), {
    code: answer.code,
    code_verifier: verifier,
  });
  return { kind: "signedIn", serverUrl, access: tokens.access, refresh: tokens.refresh };
}

const SSO_ERROR_KEYS: Record<string, string> = {
  signup_disabled: "login.sso.signupDisabled",
  email_not_verified: "login.sso.emailNotVerified",
  not_authenticated: "login.sso.notAuthenticated",
  public_url_not_configured: "login.sso.publicUrlNotConfigured",
  email_ambiguous: "login.sso.emailAmbiguous",
  email_not_trusted: "login.sso.emailNotTrusted",
  account_inactive: "login.sso.accountInactive",
  provider_cancelled: "login.sso.providerCancelled",
  provider_error: "login.sso.providerError",
  provider_unreachable: "login.sso.providerUnreachable",
};

export function ssoErrorKey(reason: string): string {
  return SSO_ERROR_KEYS[reason] ?? "login.sso.unknown";
}
