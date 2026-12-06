----------------------------- MODULE SessionPhase -----------------------------
(***************************************************************************)
(* One tab's session phase (apps/frontend/src/api_client/session.ts:16):   *)
(* `open`, or `ending` once expireSession or redirectToLogin started the   *)
(* full page load of the login page. While it is `ending`, a 401 changes   *)
(* nothing (session.ts:37): the page load is supposed to start the module  *)
(* over.                                                                   *)
(*                                                                         *)
(* The page load can be refused: while files upload, or the editor or a    *)
(* lightbox draft is unsaved, useBeforeUnloadWarning asks "Leave site?"    *)
(* and the user may stay (UploadContext.tsx:35, useEditorLeaveGuard.ts:19, *)
(* useUnsavedDraftsGuard.ts:16). The tab can then get a session again:     *)
(* a sign-in in another tab (the cookies are shared), or the protected     *)
(* shell's <Navigate to="/login"> (routes/_protected/route.tsx:33) and a   *)
(* sign-in there (useLoginMutation.ts:70-75), neither of which resets the  *)
(* phase. The session can end on the server at any time: a logout in      *)
(* another tab (which also clears the shared cookies), or a refresh token  *)
(* that runs out.                                                          *)
(*                                                                         *)
(* PhaseFollowsSession: the code since 1.8.0 -- the phase belongs to the  *)
(* session it ended: expireSession ignores only the 401 of a request sent  *)
(* with that refresh token or with none, so a new sign-in opens it.        *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS PhaseFollowsSession

VARIABLES phase, cookies, server, load, guard, relogged, silent

vars == <<phase, cookies, server, load, guard, relogged, silent>>

TypeOK ==
  /\ phase \in {"open", "ending"}
  /\ cookies \in {"set", "none"}
  /\ server \in {"valid", "revoked"}
  /\ load \in {"none", "pending"}
  /\ guard \in BOOLEAN
  /\ relogged \in BOOLEAN
  /\ silent \in BOOLEAN

Init ==
  /\ phase = "open"
  /\ cookies = "set"
  /\ server = "valid"
  /\ load = "none"
  /\ guard = FALSE
  /\ relogged = FALSE
  /\ silent = FALSE

(* useUploadQueue starts a run / the editor gets an unsaved edit, and back. *)
UseBeforeUnloadWarning_toggle ==
  /\ guard' = ~guard
  /\ UNCHANGED <<phase, cookies, server, load, relogged, silent>>

(* Another tab's useLogoutMutation: LogoutView blacklists, clearAuthCookies. *)
LogoutInOtherTab ==
  /\ server = "valid"
  /\ server' = "revoked" /\ cookies' = "none"
  /\ UNCHANGED <<phase, load, guard, relogged, silent>>

(* The refresh token runs out (REFRESH_TOKEN_LIFETIME) or is blacklisted. *)
RefreshTokenRunsOut ==
  /\ server = "valid"
  /\ server' = "revoked"
  /\ UNCHANGED <<phase, cookies, load, guard, relogged, silent>>

(* client.ts:232-255 a 401 no refresh fixes, then api.ts:103              *)
(* handleUnauthorized -> session.ts:36-51 expireSession.                   *)
ExpireSession ==
  /\ server = "revoked" \/ cookies = "none"
  /\ IF phase = "ending"
     THEN /\ silent' = (silent \/ relogged)
          /\ UNCHANGED <<phase, cookies, load>>
     ELSE /\ phase' = "ending" /\ cookies' = "none" /\ load' = "pending"
          /\ UNCHANGED silent
  /\ UNCHANGED <<server, guard, relogged>>

(* "Leave site?" -- the user stays: the login page load is cancelled. *)
BeforeUnload_stay ==
  /\ load = "pending" /\ guard
  /\ load' = "none"
  /\ UNCHANGED <<phase, cookies, server, guard, relogged, silent>>

(* pageLoad.ts loadPage: the login page loads and the module starts over. *)
LoadPage_commit ==
  /\ load = "pending"
  /\ phase' = "open" /\ load' = "none" /\ guard' = FALSE /\ relogged' = FALSE
  /\ UNCHANGED <<cookies, server, silent>>

(* useLoginMutation.ts:70-75 setAuthCookie, in this tab or another one. *)
SignIn ==
  /\ cookies = "none" /\ load = "none"
  /\ cookies' = "set" /\ server' = "valid"
  /\ relogged' = (relogged \/ (phase = "ending" /\ ~PhaseFollowsSession))
  /\ phase' = IF PhaseFollowsSession THEN "open" ELSE phase
  /\ UNCHANGED <<load, guard, silent>>

Next ==
  \/ UseBeforeUnloadWarning_toggle \/ LogoutInOtherTab \/ RefreshTokenRunsOut
  \/ ExpireSession \/ BeforeUnload_stay \/ LoadPage_commit \/ SignIn

Spec == Init /\ [][Next]_vars

(* A session that ends sends the tab to the login page, at least once per  *)
(* session: no expiry of a new session finds the phase still `ending`.     *)
EverySessionEndReachesLogin == ~silent
=============================================================================
