---
title: "Single sign-on (OIDC)"
description: "Letting people log in with Keycloak, Authentik, Authelia, Zitadel, Google or any other OpenID Connect provider"
sidebar_position: 2
---

LibrePhotos can hand login over to an external identity provider that speaks
**OpenID Connect** — Keycloak, Authentik, Authelia, Zitadel, Okta, Google, Entra
ID and so on. After the provider confirms who someone is, LibrePhotos issues its
own normal session, so everything downstream behaves exactly as it does for a
password login.

Username-and-password login keeps working alongside it. Turning SSO on does not
take anyone's existing way of logging in away.

## What you need before starting {#what-you-need-before-starting}

- **Your server's public URL**, set as the `FRONTEND_BASE_URL` environment
  variable (for example `https://photos.example.com`). This one is not optional.
  The reverse proxy in front of the backend rewrites the `Host` header, so
  LibrePhotos genuinely cannot work out its own public address from an incoming
  request — it has to be told. Without it the login button reports that SSO is
  not fully configured.
- **An email provider configured** in Site settings, *if* you want LibrePhotos to
  create accounts on first login. See the email settings page. Without email
  configured, LibrePhotos will not create accounts over SSO, because it has no
  way to act on the provider's claim that an address is verified.

## Registering LibrePhotos with your identity provider {#registering-librephotos-with-your-identity-provider}

Create a **confidential client** (one with a client secret) at your provider and
give it this redirect URI:

```
https://your-librephotos-url/api/accounts/oidc/<provider_id>/login/callback/
```

`<provider_id>` is a short name you choose in the next step — `keycloak`,
`authentik`, `google`, whatever you like. It must match exactly.

Note down the client ID, the client secret, and the provider's **issuer URL** (the
one whose `/.well-known/openid-configuration` document describes it).

## Telling LibrePhotos about the provider {#telling-librephotos-about-the-provider}

In the Django admin (`/api/django-admin/`), under **Social applications**, add one:

| Field | Value |
| --- | --- |
| Provider | **OpenID Connect** |
| Provider ID | the `<provider_id>` you used in the redirect URI |
| Name | what the login button should say, if you add more than one provider |
| Client id | from your provider |
| Secret key | from your provider |
| Settings | `{"server_url": "https://your-idp/realms/example"}` — the issuer URL |
| Sites | pick your site |

Then, in the app, open **Admin area > Site settings** and find the **Single
sign-on** group. Each change saves at once. <Since version="1.5.0" /> Up to 1.4.0
these switches were only on the Constance page of the Django admin, under the
names in brackets.

- **Show the single sign-on button** (`OIDC_ENABLED`): the on/off switch. While
  it is off, the login button is hidden *and* the SSO endpoints are inactive, so
  switching it off is a real way to stop SSO logins.
- **Button label** (`OIDC_BUTTON_LABEL`): the text on the login button, e.g.
  "Sign in with Keycloak", at most 64 characters. With more than one provider
  each button shows its provider's name instead.
- **Allow sign-ups over single sign-on** (`OIDC_ALLOW_SIGNUP`): whether a
  first-time SSO login may create a new LibrePhotos account. Off by default; also
  requires email to be configured.

The provider itself is only added and changed in the Django admin, as above. The
group lists the providers it finds, and warns under the switches when SSO cannot
work yet: no provider attached to this site, no public URL
(`FRONTEND_BASE_URL`), or, for sign-ups, no email set up.

## How accounts are matched up {#how-accounts-are-matched-up}

On a first SSO login, LibrePhotos looks for an existing account whose email
matches the one the provider reports:

- **A single matching account, and the provider says the address is verified** →
  the two are linked, and from then on the provider's stable user id identifies
  that person, as long as the account's address is trusted (see below).
- **The matching account's address is not trusted** → refused, and no new
  account is made for the address. <Since version="1.8.0" /> Up to 1.7.0, any
  account with the address was linked, so someone who typed another person's
  address into their own profile got that person's SSO identity on its first
  login.
- **The provider has not verified the address** → refused. Otherwise anyone able
  to register your email address at the provider could claim your account.
- **Two or more accounts share the address** → refused, whether or not sign-ups
  over SSO are on, because there is no single right answer. LibrePhotos does not
  create yet another account with the same address either.
- **The matching account is deactivated** → refused, also when it was linked
  before, and no new account is made for its address. Turn the account back on
  to let it sign in. <Since version="1.7.0" /> Up to 1.6.0, a deactivated account
  was linked, and signed in as soon as it was turned back on.
- **The provider sends no address** → refused, since there is nothing to match
  on and no verified address to create an account with.
- **No matching account** → a new one is created only if `OIDC_ALLOW_SIGNUP` is on
  *and* email is configured. Otherwise create the account first (or set its email
  to match) and let the user sign in again.

Accounts created through SSO are never administrators. Grant that in the admin
afterwards if you want it.

<Since version="1.8.0" /> An account created through SSO has no LibrePhotos
password. To set one in **Profile**, or to change its e-mail address there, the
user must have signed in within the last 10 minutes; otherwise LibrePhotos asks
them to sign in again first. Accounts with a password confirm such a change with
their current password instead.

<Since version="1.8.0" /> Signing in again goes through the identity provider
the usual way. LibrePhotos sends the browser straight to the provider
(`SOCIALACCOUNT_LOGIN_ON_GET`) and does not ask it to show its login page again
(no `prompt=login`), so while the provider still has a session in that browser,
it signs the user back in without asking for anything. The 10-minute rule
therefore protects against a LibrePhotos token that was copied and is used
elsewhere, not against someone who sits down at a browser that is still signed
in to the provider. To close that gap too, have the provider ask for the
password again, or keep its sessions short.

### Which addresses are trusted {#which-addresses-are-trusted}

<Since version="1.8.0" />

An account's email address is trusted for SSO when:

- an admin set it: in the user editor (**Admin area > Users**), when creating
  the account (staff included), or in the Django admin;
- it is the first admin's own, given at first-time setup up to 1.7.0, or with
  `adminEmail` in Docker;
- the account was created by an SSO login, or an earlier SSO login of the same
  account reported that address as verified.

An address a user types into their own **Profile** is not trusted until one of
these happens, and any change of the address in the profile, even of its case,
takes the trust away. Sign-ups other than the first admin's are not trusted
either. The first-time setup no longer asks for an address: to connect the first admin
to SSO, set the address in the Django admin. To vouch for an address a user typed, an admin changes it in the user
editor: an admin saving the dialog with the address the user typed unchanged
does not trust it, so clear it, save, enter it again and save.

Addresses match when they are equal apart from the case of the letters A to Z.
Other letters must be the same: `straße@` and `strasse@` are different
addresses, and so are a dotless `ı` and an `i`.

Updating to 1.8.0 decides the trust of the addresses accounts already have,
depending on **Allow user registration** (Admin area > Site settings) at the
moment of the update:

- **Off** (the default): every existing address is trusted. Only admins could
  create accounts, so the addresses are the ones they gave or the users typed
  into their own profiles, as in a family install. Nothing changes for SSO.
- **On**: anyone could have signed up and typed any address, so LibrePhotos
  trusts only the addresses of admins (staff and superusers) and the ones an
  identity provider already reported as verified for that account. Every other
  existing address is not trusted, also on accounts an admin created, and its
  first SSO login is refused until it becomes trusted: an admin sets it again in
  the user editor as described above, or, for an account already linked to a
  provider, an SSO login reports the address as verified.

Accounts already linked to a provider keep signing in either way.

## Using LDAP accounts {#using-ldap-accounts}

LibrePhotos does not connect to an LDAP directory itself. Instead, point your
identity provider at the directory and LibrePhotos at the provider: people then
log in with their directory username and password at the provider, and
LibrePhotos gets the result over OpenID Connect. Every common self-hosted
provider can do this.

- **Authelia**: set up the
  [LDAP authentication backend](https://www.authelia.com/configuration/first-factor/ldap/)
  (it works with LLDAP, OpenLDAP and Active Directory), then add LibrePhotos as an
  [OpenID Connect client](https://www.authelia.com/integration/openid-connect/introduction/).
- **Authentik**: add an
  [LDAP source](https://docs.goauthentik.io/users-sources/sources/protocols/ldap/)
  that syncs your directory, then an
  [OAuth2/OpenID provider](https://docs.goauthentik.io/add-secure-apps/providers/oauth2/)
  with an application for LibrePhotos.
- **Keycloak**: in your realm, add
  [User Federation with an LDAP provider](https://www.keycloak.org/docs/latest/server_admin/index.html#_ldap),
  then a confidential
  [OpenID Connect client](https://www.keycloak.org/docs/latest/server_admin/index.html#_oidc_clients).
  Turn on **Trust Email** on the LDAP provider, or Keycloak reports directory
  addresses as unverified and LibrePhotos refuses them.

What this means for accounts: LibrePhotos matches people by the email address the
directory holds, and only when the provider says it is verified (see
[How accounts are matched up](#how-accounts-are-matched-up)). Either give each
LibrePhotos account the same email as in the directory, or turn on sign-ups over
SSO so that a first login creates the account.

## Mobile app {#mobile-app}

<Since version="1.9.0" /> The [mobile app](../mobile/librephotos-mobile.md#first-login) shows the same
buttons on its login screen. It opens the provider in a browser inside the app; after the sign-in the
server sends the app a one-time code, and the app trades it for its session. Up to 1.7.0 the app only
signed in with a username and password.

The code goes only to an app address listed in `MOBILE_SSO_REDIRECTS` (see
[Environment variables](../../installation/environment-variables.md#mobile-sso-redirects)). The default,
`librephotos://`, covers a build of the app. In Expo Go the app's address names the computer that serves
it, for example `exp://192.168.1.20:8081/--/login`; the app shows it when a sign-in did not finish. Add
it without the path:

```
MOBILE_SSO_REDIRECTS=librephotos://,exp://192.168.1.20:8081
```

The code works once, for two minutes, and only together with a secret that stays in the app that
started the sign-in, so a copy of the code is of no use to anyone else. Each address on the list is
trusted with sign-ins: add only addresses of computers you run. Any app on a phone can claim the
`librephotos://` scheme, so an app made for this on a user's phone could get a session of that user;
leave the variable empty to turn single sign-on in the app off.

A user who only ever signed in through the provider has no LibrePhotos password; they can set one
with **Forgot password?** on the login page (this needs email to be configured).

## Desktop app {#desktop-app}

<Since version="1.9.0" /> The [desktop app](../desktop/server.md#signing-in) shows the same buttons once
it has found your server. It opens the provider in your usual browser, never in a window of its own.
After the sign-in the server sends the one-time code to an address on the computer itself,
`http://127.0.0.1:<port>/sso`, where the app listens until the sign-in ends, and the app trades the code
for its session as the mobile app does.

That address, `http://127.0.0.1:<port>/sso` and nothing else, is allowed without an entry in
`MOBILE_SSO_REDIRECTS`: it reaches only a program on the computer the browser runs on, and the code works
only together with the secret that stays in the app that started the sign-in. `DESKTOP_SSO_LOOPBACK=false`
turns single sign-on off in the desktop app; an empty `MOBILE_SSO_REDIRECTS` turns it off in the mobile
app only. See [environment variables](../../installation/environment-variables.md).

## When something goes wrong {#when-something-goes-wrong}

A failed attempt returns to the login page with an explanation. The usual causes:

| Message | What to change |
| --- | --- |
| That account is not known to LibrePhotos. Ask an administrator to create it, or to allow sign-ups over SSO. | Create the account, or turn on `OIDC_ALLOW_SIGNUP` |
| Your identity provider has not verified that email address, so it cannot be used to sign in. | Verify the address at your identity provider |
| More than one LibrePhotos account uses this email address. Ask an administrator to fix it. | Give each LibrePhotos account its own email address (or clear it on the ones that should not log in over SSO) |
| The LibrePhotos account with this email address has not been confirmed for single sign-on. Ask an administrator to set the address in the user editor. | Set the address in the user editor as an admin (see [Which addresses are trusted](#which-addresses-are-trusted)) |
| Sign-in was cancelled at your identity provider. | Nothing to fix: the user pressed Cancel or declined access. Try again |
| Your identity provider could not complete the sign-in. Check the server logs for details. | Look in the server log for the line starting `SSO login via`; it names the reason (for example an expired login, or the provider refusing the client secret) |
| This LibrePhotos account is turned off. Ask an administrator to turn it back on. | The matching account is deactivated: turn it back on |
| Single sign-on is not fully configured: the administrator needs to set this server's public URL (FRONTEND_BASE_URL). | Set `FRONTEND_BASE_URL` |
| Provider-side "invalid redirect URI" | The redirect URI at your provider must match the callback URL above exactly, including the trailing slash |

<Since version="1.8.0" /> When LibrePhotos cannot reach the identity provider at
all (it is down, or its address does not resolve from the LibrePhotos server),
the login page says "LibrePhotos could not reach your identity provider. Try
again later, or sign in with your password." The server log has a warning
starting `SSO provider`. Check that the server reaches the provider's address.
Up to 1.7.0 the browser showed a server error instead.
If the provider answers its discovery address with an error instead, for
example a 404 for a wrong realm in the server URL, the login page shows the
general provider error and the server log has a warning naming the answer.
Check the server URL.
