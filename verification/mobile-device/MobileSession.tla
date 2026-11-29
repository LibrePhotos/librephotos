----------------------------- MODULE MobileSession -----------------------------
(***************************************************************************)
(* Mobile logout and a login as another account, against a sync drain     *)
(* and a token refresh that are already running.                          *)
(*                                                                         *)
(* Tokens: expo-secure-store (apps/mobile/src/lib/tokenStorage.ts:31-47).  *)
(* The api-client refresh (packages/api-client/src/transport/client.ts:    *)
(* 153-186) reads the refresh token, posts it, and stores the answer with  *)
(* tokens.setAccessToken without checking that the refresh token is still *)
(* the one it sent. The server answers a refresh it took before the        *)
(* blacklist with a fresh access token for that account.                   *)
(* Logout (features/profile/ProfileScreen.tsx:37-42, useLogoutMutation):   *)
(* blacklist, queryClient.clear(), tokenStorage.clearTokens(),             *)
(* onLoggedOut. It does not cancel the drain (cancelSync is never called), *)
(* and the one mirror database (db/client.ts:12) keeps remote_photo,       *)
(* outbox, upload_queue, local_asset.hash and thumb_cache.                 *)
(* Login (features/auth/LoginScreen.tsx:31-45): setTokens, onLoggedIn;     *)
(* SeedOnLogin calls runSync, which joins a drain already in flight        *)
(* (sync/orchestrator.ts:142).                                             *)
(* A drain step is one request: it reads the access token from storage     *)
(* (apiClient, or getAccessToken in sync/run.ts:63 for uploads) and writes *)
(* what it got into the mirror, or uploads the device photo, which         *)
(* enqueueBackups then never queues again (upload-queue.ts:34).            *)
(*                                                                         *)
(* RefreshGuard: the code, refreshToken stores its answer only if the      *)
(* stored refresh token is still the one it sent.                          *)
(* LogoutWipes: the code, logout stops the drain and waits for it, wipes   *)
(* the local data, and a login as another account does the same first     *)
(* (sync/account.ts).                                                       *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS RefreshGuard, LogoutWipes

Users == {"A", "B"}
None == "none"

VARIABLES access, refreshTok, session, refreshing, drain, mirror, queue,
          uploadedTo, wrongAccount, logins

vars == <<access, refreshTok, session, refreshing, drain, mirror, queue,
          uploadedTo, wrongAccount, logins>>

TypeOK ==
  /\ access \in Users \cup {None}
  /\ refreshTok \in Users \cup {None}
  /\ session \in Users \cup {None}
  /\ refreshing \in Users \cup {None}
  /\ drain \in BOOLEAN
  /\ mirror \subseteq Users
  /\ queue \in {"pending", "done"}
  /\ uploadedTo \subseteq Users
  /\ wrongAccount \in BOOLEAN
  /\ logins \in 0..1

Init ==
  /\ access = "A" /\ refreshTok = "A" /\ session = "A"
  /\ refreshing = None
  /\ drain = TRUE
  /\ mirror = {"A"}
  /\ queue = "pending"
  /\ uploadedTo = {}
  /\ wrongAccount = FALSE
  /\ logins = 0

\* refreshToken(): the access token is close to expiry or a request got 401.
StartRefresh ==
  /\ refreshing = None /\ refreshTok # None
  /\ refreshing' = refreshTok
  /\ UNCHANGED <<access, refreshTok, session, drain, mirror, queue, uploadedTo, wrongAccount, logins>>

\* The answer arrives: tokens.setAccessToken(access).
AnswerRefresh ==
  /\ refreshing # None
  /\ access' = IF RefreshGuard /\ refreshTok # refreshing THEN access ELSE refreshing
  /\ refreshing' = None
  /\ UNCHANGED <<refreshTok, session, drain, mirror, queue, uploadedTo, wrongAccount, logins>>

\* One drain step that talks to the server with the stored access token.
DrainPull ==
  /\ drain /\ access # None
  /\ mirror' = mirror \cup {access}
  /\ wrongAccount' = (wrongAccount \/ access # session)
  /\ UNCHANGED <<access, refreshTok, session, refreshing, drain, queue, uploadedTo, logins>>

DrainUpload ==
  /\ drain /\ access # None /\ queue = "pending"
  /\ uploadedTo' = uploadedTo \cup {access}
  /\ queue' = "done"
  /\ wrongAccount' = (wrongAccount \/ access # session)
  /\ UNCHANGED <<access, refreshTok, session, refreshing, drain, mirror, logins>>

DrainEnd ==
  /\ drain
  /\ drain' = FALSE
  /\ UNCHANGED <<access, refreshTok, session, refreshing, mirror, queue, uploadedTo, wrongAccount, logins>>

Logout ==
  /\ session \in Users
  /\ access' = None /\ refreshTok' = None /\ session' = None
  /\ IF LogoutWipes
     THEN /\ drain' = FALSE /\ mirror' = {} /\ queue' = "pending"
     ELSE UNCHANGED <<drain, mirror, queue>>
  /\ UNCHANGED <<refreshing, uploadedTo, wrongAccount, logins>>

\* Sign in as B; SeedOnLogin starts a drain or joins the running one.
LoginB ==
  /\ session = None /\ logins = 0
  /\ access' = "B" /\ refreshTok' = "B" /\ session' = "B"
  /\ drain' = TRUE
  /\ logins' = 1
  /\ UNCHANGED <<refreshing, mirror, queue, uploadedTo, wrongAccount>>

Next == StartRefresh \/ AnswerRefresh \/ DrainPull \/ DrainUpload \/ DrainEnd \/ Logout \/ LoginB

Spec == Init /\ [][Next]_vars

\* Nothing goes to the server as an account that is not the signed-in one.
NoRequestAsOtherAccount == ~wrongAccount

\* The mirror only holds the signed-in account's data.
MirrorIsTheSessions == session \in Users => mirror \subseteq {session}

\* The device photo counts as backed up only if it is on this account.
BackedUpMeansThisAccount == (session \in Users /\ queue = "done") => session \in uploadedTo
===============================================================================
