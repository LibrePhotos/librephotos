export type SsoFlow = { flow: number; redirectUri: string };
export type SsoAnswer = { kind: "code"; code: string } | { kind: "refused"; reason: string } | { kind: "cancelled" };

export class SsoCancelled extends Error {
  constructor() {
    super("The sign-in was cancelled.");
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

const SSO_ERRORS: Record<string, string> = {
  signup_disabled:
    "That account is not known to LibrePhotos. Ask an administrator to create it, or to allow sign-ups over SSO.",
  email_not_verified: "Your identity provider has not verified that email address, so it cannot be used to sign in.",
  not_authenticated: "The sign-in did not complete. Please try again.",
  public_url_not_configured:
    "Single sign-on is not fully configured: the administrator needs to set this server's public URL (FRONTEND_BASE_URL).",
  email_ambiguous: "More than one LibrePhotos account uses this email address. Ask an administrator to fix it.",
  email_not_trusted:
    "The LibrePhotos account with this email address has not been confirmed for single sign-on. Ask an administrator to set the address in the user editor.",
  account_inactive: "This LibrePhotos account is turned off. Ask an administrator to turn it back on.",
  provider_cancelled: "Sign-in was cancelled at your identity provider.",
  provider_error: "Your identity provider could not complete the sign-in. Check the server logs for details.",
  provider_unreachable:
    "LibrePhotos could not reach your identity provider. Try again later, or sign in with your password.",
};

export function ssoErrorText(reason: string): string {
  return SSO_ERRORS[reason] ?? "Single sign-on failed. Please try again or use your password.";
}
