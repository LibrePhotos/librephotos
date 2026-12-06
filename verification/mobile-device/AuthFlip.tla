------------------------------- MODULE AuthFlip -------------------------------
(***************************************************************************)
(* The mobile app's auth flip on a 401 (packages/api-client/src/transport/ *)
(* client.ts with apps/mobile/src/lib/apiClient.ts, which sets no          *)
(* onUnauthorized).                                                        *)
(*                                                                         *)
(* A request is sent with an expired access token and answered 401         *)
(* (client.ts:229-232). It calls refreshToken(), single-flight             *)
(* (client.ts:153-186). The refresh call can be answered with a new token, *)
(* refused by the server (the refresh token is expired or blacklisted), or *)
(* fail for a transient reason: a dropped connection, a 5xx from a proxy   *)
(* while the backend restarts, the refresh throttle's 429. refreshToken    *)
(* maps the last two to null too (client.ts:166-178). A request whose      *)
(* refresh gave null still holds its 401 and runs tokens.clearTokens() and *)
(* onAuthError (client.ts:248-254), which signs the app out               *)
(* (stores/auth.ts:48).                                                    *)
(*                                                                         *)
(* With no refresh token left (cleared), refreshToken() returns null at   *)
(* once (client.ts:157-158): modelled as a refused answer.                 *)
(*                                                                         *)
(* KeepOnTransient: the code, refreshToken reports "unavailable" apart from*)
(* "refused", and only "refused" clears the tokens.                        *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Reqs, KeepOnTransient

VARIABLES req, refresh, refreshAnswer, tokens, signedOut, everRefused

vars == <<req, refresh, refreshAnswer, tokens, signedOut, everRefused>>

TypeOK ==
  /\ req \in [Reqs -> {"idle", "got401", "waiting", "ok", "failed"}]
  /\ refresh \in {"none", "inflight", "done"}
  /\ refreshAnswer \in {"none", "new", "refused", "transient"}
  /\ tokens \in {"valid", "cleared"}
  /\ signedOut \in BOOLEAN
  /\ everRefused \in BOOLEAN

Init ==
  /\ req = [r \in Reqs |-> "idle"]
  /\ refresh = "none"
  /\ refreshAnswer = "none"
  /\ tokens = "valid"
  /\ signedOut = FALSE
  /\ everRefused = FALSE

\* request(): doFetch with the expired access token, answered 401.
Send(r) ==
  /\ req[r] = "idle" /\ tokens = "valid"
  /\ req' = [req EXCEPT ![r] = "got401"]
  /\ UNCHANGED <<refresh, refreshAnswer, tokens, signedOut, everRefused>>

\* refreshToken(): start the single-flight refresh, or join it.
AwaitRefresh(r) ==
  /\ req[r] = "got401"
  /\ req' = [req EXCEPT ![r] = "waiting"]
  /\ refresh' = "inflight"
  /\ refreshAnswer' = IF refresh = "inflight" THEN refreshAnswer ELSE "none"
  /\ UNCHANGED <<tokens, signedOut, everRefused>>

\* The server (or the network) answers the refresh.
AnswerRefresh(a) ==
  /\ refresh = "inflight"
  /\ refresh' = "done"
  /\ refreshAnswer' = IF tokens = "cleared" THEN "refused" ELSE a
  /\ everRefused' = (everRefused \/ refreshAnswer' = "refused")
  /\ UNCHANGED <<req, tokens, signedOut>>

\* The waiting request resumes: retry with the new token, or give up.
Resume(r) ==
  /\ req[r] = "waiting" /\ refresh = "done"
  /\ IF refreshAnswer = "new"
     THEN /\ req' = [req EXCEPT ![r] = "ok"]
          /\ UNCHANGED <<tokens, signedOut>>
     ELSE /\ req' = [req EXCEPT ![r] = "failed"]
          /\ IF KeepOnTransient /\ refreshAnswer = "transient"
             THEN UNCHANGED <<tokens, signedOut>>
             ELSE /\ tokens' = "cleared"
                  /\ signedOut' = TRUE
  /\ UNCHANGED <<refresh, refreshAnswer, everRefused>>

Next ==
  \/ \E r \in Reqs : Send(r) \/ AwaitRefresh(r) \/ Resume(r)
  \/ \E a \in {"new", "refused", "transient"} : AnswerRefresh(a)

Spec == Init /\ [][Next]_vars

\* Only a refresh the server refused may delete the refresh token.
SignedOutOnlyWhenRefused ==
  tokens = "cleared" => everRefused
===============================================================================
