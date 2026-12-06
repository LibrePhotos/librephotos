---- MODULE TokenRevocation ----
\* The sessions of one account: the owner's browser, and another party who
\* holds a copy of the browser's refresh cookie and knows the first password.
\* The owner changes the password (profile or reset link); the other party
\* signs in with the old password at the same time, and uses whatever access
\* token it got to change the password itself.
\*   LoginCheck   : CustomTokenObtainPairView -> authenticate(): reads the row
\*                  and checks a password the other party knows (slow).
\*   LoginIssue   : session_token_for (apps/backend/api/accounts/tokens.py):
\*                  RefreshToken.for_user INSERTs the OutstandingToken with no
\*                  lock; its password_fingerprint claim is the hash the check
\*                  read. The login answers an access token with the same claim.
\*   RefreshCheck : CustomTokenRefreshView -> PasswordCheckedRefreshSerializer:
\*                  with Fingerprint, the claim must match the user's current
\*                  get_session_auth_hash(); then simplejwt's blacklist check.
\*                  Mints an access token that copies the claim.
\*   RefreshMint  : str(refresh.access_token), not under the blacklist's lock
\*                  (TokenRevocationLogoutRace, accepted).
\*   OwnerChange  : the owner's PATCH /api/user/<id>/ {password} or a reset:
\*                  save_user_fields (apps/backend/api/accounts/sessions.py)
\*                  commits the hash and end_sessions in one transaction.
\*   TakeOverCheck: the other party's PATCH /api/user/<id>/ {password} with an
\*                  access token it holds, up to the write. With AccessCheck the
\*                  authentication (PasswordCheckedJWTAuthentication,
\*                  JWTCookieAuthentication) refuses a token whose claim no
\*                  longer matches; with CurrentPassword,
\*                  UserSerializer.update -> require_current_password refuses it
\*                  without the password the account has now. Both read the row
\*                  at the start of the request.
\*   TakeOverWrite: save_user_fields. With CompareAndSet it locks the row
\*                  (select_for_update in transaction.atomic()) and answers 409
\*                  unless the stored hash is still the one the request was
\*                  authenticated with; the hashing happened before, outside it.
\*   Rotate(who)  : RenewsOwnSessionMixin -> renew_session after the change
\*                  committed (a separate step): a new refresh token for whoever
\*                  made the change, with the fingerprint of the hash that change
\*                  wrote. Cookie = "keep" is the first design instead: the
\*                  request's own refresh cookie is left off the blacklist.
\*   Logout       : LogoutView blacklists the browser's token.
EXTENDS Naturals, FiniteSets

CONSTANTS Revoke, Fingerprint, AccessCheck, CurrentPassword, CompareAndSet,
          Cookie, MaxTokens, MaxChanges

VARIABLES n, fp, bl, copied, browser, hash, knows, att, login, loginFp,
          rotOwner, rotOther, ownerChanged, changerOk, take, takeHash,
          ref, refTok, refAfter, loggedOut, bad, mintAfterLogout
vars == <<n, fp, bl, copied, browser, hash, knows, att, login, loginFp,
          rotOwner, rotOther, ownerChanged, changerOk, take, takeHash,
          ref, refTok, refAfter, loggedOut, bad, mintAfterLogout>>

Tokens == 1..MaxTokens
None == MaxChanges + 1

Init ==
  /\ n = 1
  /\ fp = [t \in Tokens |-> 0]
  /\ bl = [t \in Tokens |-> FALSE]
  /\ copied = [t \in Tokens |-> t = 1]
  /\ browser = 1
  /\ hash = 0
  /\ knows = {0}
  /\ att = None
  /\ login = "idle"
  /\ loginFp = 0
  /\ rotOwner = None
  /\ rotOther = None
  /\ ownerChanged = FALSE
  /\ changerOk = FALSE
  /\ take = "idle"
  /\ takeHash = 0
  /\ ref = "idle"
  /\ refTok = 0
  /\ refAfter = FALSE
  /\ loggedOut = FALSE
  /\ bad = FALSE
  /\ mintAfterLogout = FALSE

Valid(t) == ~bl[t] /\ (Fingerprint => fp[t] = hash)
AccessValid(f) == f # None /\ ((Fingerprint /\ AccessCheck) => f = hash)

Blacklisted(keep) ==
  [t \in Tokens |-> bl[t] \/ (Revoke /\ t <= n /\ t # keep)]

LoginCheck ==
  /\ login \in {"idle", "done"}
  /\ hash \in knows
  /\ login' = "checked"
  /\ loginFp' = hash
  /\ UNCHANGED <<n, fp, bl, copied, browser, hash, knows, att, rotOwner, rotOther, ownerChanged, changerOk, take, takeHash, ref, refTok, refAfter, loggedOut, bad, mintAfterLogout>>

LoginIssue ==
  /\ login = "checked"
  /\ n < MaxTokens
  /\ n' = n + 1
  /\ fp' = [fp EXCEPT ![n + 1] = loginFp]
  /\ copied' = [copied EXCEPT ![n + 1] = TRUE]
  /\ att' = loginFp
  /\ login' = "done"
  /\ UNCHANGED <<bl, browser, hash, knows, loginFp, rotOwner, rotOther, ownerChanged, changerOk, take, takeHash, ref, refTok, refAfter, loggedOut, bad, mintAfterLogout>>

OwnerChange ==
  /\ hash < MaxChanges
  /\ ~loggedOut
  /\ hash' = hash + 1
  /\ bl' = Blacklisted(IF Cookie = "keep" THEN browser ELSE 0)
  /\ rotOwner' = IF Cookie = "rotate" /\ Valid(browser) THEN hash + 1 ELSE None
  /\ ownerChanged' = TRUE
  /\ changerOk' = (Cookie = "keep" /\ Valid(browser))
  /\ UNCHANGED <<take, takeHash, n, fp, copied, browser, knows, att, login, loginFp, rotOther, ref, refTok, refAfter, loggedOut, bad, mintAfterLogout>>

TakeOverCheck ==
  /\ take = "idle"
  /\ AccessValid(att)
  /\ (CurrentPassword => hash \in knows)
  /\ take' = "checked"
  /\ takeHash' = hash
  /\ UNCHANGED <<n, fp, bl, copied, browser, hash, knows, att, login, loginFp, rotOwner, rotOther, ownerChanged, changerOk, ref, refTok, refAfter, loggedOut, bad, mintAfterLogout>>

TakeOverWrite ==
  /\ take = "checked"
  /\ hash < MaxChanges
  /\ take' = "done"
  /\ IF CompareAndSet /\ hash # takeHash
       THEN UNCHANGED <<bl, hash, knows, rotOther, changerOk>>
       ELSE /\ hash' = hash + 1
            /\ knows' = knows \cup {hash + 1}
            /\ bl' = Blacklisted(0)
            /\ rotOther' = IF Cookie = "rotate" THEN hash + 1 ELSE None
            /\ changerOk' = FALSE
  /\ UNCHANGED <<n, fp, copied, browser, att, login, loginFp, rotOwner, ownerChanged, takeHash, ref, refTok, refAfter, loggedOut, bad, mintAfterLogout>>

RotateOwner ==
  /\ rotOwner # None
  /\ n < MaxTokens
  /\ n' = n + 1
  /\ fp' = [fp EXCEPT ![n + 1] = rotOwner]
  /\ browser' = n + 1
  /\ rotOwner' = None
  /\ changerOk' = (rotOwner = hash)
  /\ UNCHANGED <<take, takeHash, bl, copied, hash, knows, att, login, loginFp, rotOther, ownerChanged, ref, refTok, refAfter, loggedOut, bad, mintAfterLogout>>

RotateOther ==
  /\ rotOther # None
  /\ n < MaxTokens
  /\ n' = n + 1
  /\ fp' = [fp EXCEPT ![n + 1] = rotOther]
  /\ copied' = [copied EXCEPT ![n + 1] = TRUE]
  /\ att' = rotOther
  /\ rotOther' = None
  /\ UNCHANGED <<take, takeHash, bl, browser, hash, knows, login, loginFp, rotOwner, ownerChanged, changerOk, ref, refTok, refAfter, loggedOut, bad, mintAfterLogout>>

RefreshCheck(t) ==
  /\ ref = "idle"
  /\ t <= n
  /\ Valid(t)
  /\ ref' = "checked"
  /\ refTok' = t
  /\ refAfter' = loggedOut
  /\ att' = IF copied[t] THEN fp[t] ELSE att
  /\ bad' = (bad \/ (copied[t] /\ ownerChanged))
  /\ UNCHANGED <<take, takeHash, n, fp, bl, copied, browser, hash, knows, login, loginFp, rotOwner, rotOther, ownerChanged, changerOk, loggedOut, mintAfterLogout>>

RefreshMint ==
  /\ ref = "checked"
  /\ ref' = "idle"
  /\ mintAfterLogout' = (mintAfterLogout \/ (loggedOut /\ ~refAfter /\ refTok = browser))
  /\ UNCHANGED <<take, takeHash, n, fp, bl, copied, browser, hash, knows, att, login, loginFp, rotOwner, rotOther, ownerChanged, changerOk, refTok, refAfter, loggedOut, bad>>

Logout ==
  /\ ~loggedOut
  /\ bl' = [bl EXCEPT ![browser] = TRUE]
  /\ loggedOut' = TRUE
  /\ changerOk' = FALSE
  /\ UNCHANGED <<take, takeHash, n, fp, copied, browser, hash, knows, att, login, loginFp, rotOwner, rotOther, ownerChanged, ref, refTok, refAfter, bad, mintAfterLogout>>

Next ==
  \/ LoginCheck \/ LoginIssue \/ OwnerChange \/ TakeOverCheck \/ TakeOverWrite
  \/ RotateOwner \/ RotateOther \/ RefreshMint \/ Logout
  \/ \E t \in Tokens : RefreshCheck(t)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ n \in 1..MaxTokens
  /\ hash \in 0..MaxChanges
  /\ login \in {"idle", "checked", "done"}
  /\ ref \in {"idle", "checked"}

\* Once the owner changed the password, the other party never refreshes a
\* session again: no old token, no token from a racing sign-in, no token it got
\* by changing the password itself with an old access token.
NoOldSessionAfterChange == ~bad

\* The browser that changed the password is still signed in, until a later
\* change or its logout.
ChangerStaysSignedIn == changerOk => Valid(browser)

\* No access token is minted from the browser's token once its logout committed.
NoMintAfterLogout == ~mintAfterLogout
====
