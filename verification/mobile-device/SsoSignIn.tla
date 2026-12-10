---- MODULE SsoSignIn ----
\* Single sign-on on the phone's login screen while the user may keep editing
\* the server field and another app may open a link to the app's return
\* address with a code of its own (a login CSRF).
\*   Edit(s)    : the server field changes (LoginScreen, setServer).
\*   Press      : SsoSignIn.start (apps/mobile/src/features/auth/SsoSignIn.tsx)
\*                -> signInWithSso (features/auth/sso.ts): newVerifier keeps the
\*                verifier in memory, the start URL names the server of the field
\*                at that moment; the buttons are disabled while one runs.
\*   Return(k)  : openAuthSessionAsync answers: "own" is the code the server
\*                issued for this verifier, "injected" another account's code
\*                delivered to the return address, "cancel" a closed browser.
\*   Exchange   : exchangeMobileSsoCode at the server the sign-in started on
\*                (Captured) or at the field's server; the server redeems a code
\*                it issued, and with Pkce only with the matching verifier.
\*   Store      : onSignedIn(access, refresh, result.serverUrl) -> onLoggedIn
\*                -> startSession stores the tokens with that server (StoreCaptured)
\*                or with the field's.
EXTENDS Naturals

CONSTANTS Captured, StoreCaptured, Pkce, Inject

Servers == {"a", "b"}
None == "none"

VARIABLES field, phase, started, answer, tokens, stored
vars == <<field, phase, started, answer, tokens, stored>>

Session == [issuer : Servers, account : {"me", "other"}]
NoTokens == [issuer |-> None, account |-> None]
NoSession == [server |-> None, issuer |-> None, account |-> None]

Init ==
  /\ field = "a"
  /\ phase = "idle"
  /\ started = None
  /\ answer = None
  /\ tokens = NoTokens
  /\ stored = NoSession

TypeOK ==
  /\ field \in Servers
  /\ phase \in {"idle", "browser", "exchanging", "storing"}
  /\ started \in Servers \cup {None}
  /\ answer \in {"own", "injected", None}
  /\ tokens \in Session \cup {NoTokens}
  /\ stored \in [server : Servers, issuer : Servers, account : {"me", "other"}] \cup {NoSession}

Edit(s) ==
  /\ field' = s
  /\ UNCHANGED <<phase, started, answer, tokens, stored>>

Press ==
  /\ phase = "idle"
  /\ stored = NoSession
  /\ phase' = "browser"
  /\ started' = field
  /\ UNCHANGED <<field, answer, tokens, stored>>

Return(k) ==
  /\ phase = "browser"
  /\ k = "own" \/ (k = "injected" /\ Inject) \/ k = "cancel"
  /\ IF k = "cancel"
       THEN /\ phase' = "idle"
            /\ started' = None
            /\ UNCHANGED answer
       ELSE /\ phase' = "exchanging"
            /\ answer' = k
            /\ UNCHANGED started
  /\ UNCHANGED <<field, tokens, stored>>

Exchange ==
  /\ phase = "exchanging"
  /\ LET at == IF Captured THEN started ELSE field
         redeems == at = started /\ (answer = "own" \/ ~Pkce)
     IN IF redeems
          THEN /\ tokens' = [issuer |-> at, account |-> IF answer = "own" THEN "me" ELSE "other"]
               /\ phase' = "storing"
               /\ UNCHANGED started
          ELSE /\ phase' = "idle"
               /\ started' = None
               /\ UNCHANGED tokens
  /\ answer' = None
  /\ UNCHANGED <<field, stored>>

Store ==
  /\ phase = "storing"
  /\ stored' = [server |-> IF StoreCaptured THEN started ELSE field,
                issuer |-> tokens.issuer, account |-> tokens.account]
  /\ phase' = "idle"
  /\ started' = None
  /\ tokens' = NoTokens
  /\ UNCHANGED <<field, answer>>

Next ==
  \/ \E s \in Servers : Edit(s)
  \/ Press
  \/ \E k \in {"own", "injected", "cancel"} : Return(k)
  \/ Exchange
  \/ Store

Spec == Init /\ [][Next]_vars

TokensWithTheirServer == stored # NoSession => stored.server = stored.issuer

OnlyOwnAccount == stored # NoSession => stored.account = "me"
====
