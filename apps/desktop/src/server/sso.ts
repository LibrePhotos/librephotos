import { t } from "../i18n";
export type SsoFlow = { flow: number; redirectUri: string };
export type SsoAnswer = { kind: "code"; code: string } | { kind: "refused"; reason: string } | { kind: "cancelled" };

export class SsoCancelled extends Error {
  constructor() {
    super(t("sso.cancelled"));
    this.name = "SsoCancelled";
  }
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

export function randomToken(bytes: number): string {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)));
}

export function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function challengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export async function newVerifier(): Promise<{ verifier: string; challenge: string }> {
  const verifier = randomToken(32);
  return { verifier, challenge: await challengeOf(verifier) };
}

const SSO_ERRORS = {
  signup_disabled: "login.sso.errorsignupdisabled",
  email_not_verified: "login.sso.erroremailnotverified",
  not_authenticated: "login.sso.errornotauthenticated",
  public_url_not_configured: "login.sso.errorpublicurlnotconfigured",
  email_ambiguous: "login.sso.erroremailambiguous",
  email_not_trusted: "login.sso.erroremailnottrusted",
  account_inactive: "login.sso.erroraccountinactive",
  provider_cancelled: "login.sso.errorprovidercancelled",
  provider_error: "login.sso.errorprovider",
  provider_unreachable: "login.sso.errorproviderunreachable",
} as const;

const isSsoReason = (reason: string): reason is keyof typeof SSO_ERRORS => Object.hasOwn(SSO_ERRORS, reason);

export function ssoErrorText(reason: string): string {
  return t(isSsoReason(reason) ? SSO_ERRORS[reason] : "login.sso.errorunknown");
}
