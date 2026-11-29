-------------------------- MODULE SessionTransient --------------------------
(* Desktop: a request answered 401 (expired or missing access token) and the
   reactive refresh (packages/api-client/src/transport/client.ts:232-254). When the
   refresh does not succeed, clearTokens -> forget(EXPIRED) (session.ts:64-77) ->
   server_signed_out, which deletes the refresh token from the keychain (server/mod.rs:224).
   Promise: a refresh token the server still accepts is never deleted.            *)
EXTENDS Naturals

CONSTANTS Fix, MaxRequests

VARIABLES valid, keychain, phase, outcome, requests

vars == <<valid, keychain, phase, outcome, requests>>

Outcomes == {"ok", "rejected", "network", "5xx", "429"}

Init == valid = TRUE /\ keychain = TRUE /\ phase = "idle" /\ outcome = "none" /\ requests = 0

\* The refresh token expires or is blacklisted on the server.
Revoke == valid /\ valid' = FALSE /\ UNCHANGED <<keychain, phase, outcome, requests>>

\* A request reaches the server and is answered 401.
Got401 == keychain /\ phase = "idle" /\ requests < MaxRequests /\ phase' = "refreshing" /\ requests' = requests + 1 /\ UNCHANGED <<valid, keychain, outcome>>

\* The POST /auth/token/refresh/ answer; a valid token can still meet the network, a 5xx or the 60/min throttle.
RefreshAnswer(o) ==
  /\ phase = "refreshing"
  /\ (o = "ok" => valid) /\ (o = "rejected" => ~valid)
  /\ outcome' = o
  /\ phase' = "answered"
  /\ UNCHANGED <<valid, keychain, requests>>

\* refreshToken() returns null for every non-ok answer (client.ts:166-178); then clearTokens (client.ts:248-251).
Settle ==
  /\ phase = "answered"
  /\ keychain' = IF outcome = "ok" THEN keychain
                 ELSE IF Fix THEN keychain /\ outcome # "rejected"
                 ELSE FALSE
  /\ phase' = "idle" /\ outcome' = "none"
  /\ UNCHANGED <<valid, requests>>

Next == Revoke \/ Got401 \/ (\E o \in Outcomes : RefreshAnswer(o)) \/ Settle

Spec == Init /\ [][Next]_vars

TypeOK == valid \in BOOLEAN /\ keychain \in BOOLEAN /\ outcome \in Outcomes \cup {"none"}

KeepsValidRefresh == valid => keychain
=============================================================================
