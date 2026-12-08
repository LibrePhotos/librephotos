-------------------------- MODULE SessionTransient --------------------------
(* Desktop: a request answered 401 (expired or missing access token) and the
   reactive refresh (packages/api-client/src/transport/client.ts:232-254). When the
   refresh does not succeed, clearTokens -> forget(EXPIRED) (session.ts:64-77) ->
   server_signed_out, which deletes the refresh token from the keychain (server/mod.rs:224).
   The same transport signs the phone and the web app out.
   Refusal: what a 400 or 401 to the refresh ends the session with. "own": only
   one with the server's own error list (isServerErrorList), as the code does;
   "any": any 400 or 401, also a proxy's or a captive portal's page (before
   #3277); "none": mutation, no 400 or 401 ends it.
   Promises: a refresh token the server still accepts is never deleted
   (KeepsValidRefresh); one the server refused is (RefusalEnds).                  *)
EXTENDS Naturals

CONSTANTS Fix, MaxRequests, Refusal

VARIABLES valid, keychain, phase, outcome, requests, settled

vars == <<valid, keychain, phase, outcome, requests, settled>>

Outcomes == {"ok", "rejected", "foreign", "network", "5xx", "429"}

Init == valid = TRUE /\ keychain = TRUE /\ phase = "idle" /\ outcome = "none" /\ requests = 0 /\ settled = "none"

\* The refresh token expires or is blacklisted on the server.
Revoke == valid /\ valid' = FALSE /\ UNCHANGED <<keychain, phase, outcome, requests, settled>>

\* A request reaches the server and is answered 401.
Got401 == keychain /\ phase = "idle" /\ requests < MaxRequests /\ phase' = "refreshing" /\ requests' = requests + 1 /\ UNCHANGED <<valid, keychain, outcome, settled>>

\* The POST /auth/token/refresh/ answer; a valid token can still meet the network, a 5xx, the 60/min throttle
\* or a 400 or 401 page of a proxy or a captive portal ("foreign").
RefreshAnswer(o) ==
  /\ phase = "refreshing"
  /\ (o = "ok" => valid) /\ (o = "rejected" => ~valid)
  /\ outcome' = o
  /\ phase' = "answered"
  /\ UNCHANGED <<valid, keychain, requests, settled>>

\* refreshToken() returns null for every non-ok answer (client.ts:166-178); then clearTokens (client.ts:248-251).
Clears(o) == (o = "rejected" /\ Refusal # "none") \/ (o = "foreign" /\ Refusal = "any")

Settle ==
  /\ phase = "answered"
  /\ keychain' = IF outcome = "ok" THEN keychain
                 ELSE IF Fix THEN keychain /\ ~Clears(outcome)
                 ELSE FALSE
  /\ phase' = "idle" /\ outcome' = "none" /\ settled' = outcome
  /\ UNCHANGED <<valid, requests>>

Next == Revoke \/ Got401 \/ (\E o \in Outcomes : RefreshAnswer(o)) \/ Settle

Spec == Init /\ [][Next]_vars

TypeOK == valid \in BOOLEAN /\ keychain \in BOOLEAN /\ outcome \in Outcomes \cup {"none"} /\ settled \in Outcomes \cup {"none"}

KeepsValidRefresh == valid => keychain

RefusalEnds == settled = "rejected" => ~keychain
=============================================================================
