---- MODULE MobileSessionHold ----
\* The mobile app changing its own password (apps/mobile/src/features/settings/SettingsScreen.tsx):
\*   holdSessionWhile (apps/mobile/src/lib/sessionGate.ts) closes the session gate, the PATCH with the
\*   current password revokes the old refresh token on the server, the app signs in with the new
\*   password and stores the new tokens (tokenStorage.setTokens, apps/mobile/src/lib/tokenStorage.ts),
\*   then the gate opens again. The hold also opens after SESSION_HOLD_TIMEOUT_MS (ChangeTimeout).
\* The app's api client (apps/mobile/src/lib/apiClient.ts) reads its tokens through sessionTokens: the refresh
\*   token is read once the gate is open, the server answers later, and the answer is applied after
\*   that: a new access token is stored, or a 401 clears the tokens and signs the app out.
\* Another hold (Other*) may overlap the change: a sign-in stores its tokens in a hold of its own.
\* A logout (ProfileScreen -> endSession -> tokenStorage.logOutTokens) may come at any time.
\* Constants:
\*   Nesting      "count": holds are counted, the gate opens when the last ends (the code);
\*                "overwrite": one pending flag that the first hold to end clears (round 4).
\*   Compare      a refresh answer counts only for the refresh token still stored: the transport
\*                stores an access token with setAccessTokenFor(sent, access) and clears after a
\*                401 only while the stored refresh token is still the request's.
\*   RenewGuard   a 401 does not clear while a password change still runs, also after its hold timed
\*                out (isSessionRenewing); FALSE: only while the gate is closed (round 5).
\*   Abandon      a logout releases every hold and clears for real; FALSE: the clear is a no-op
\*                while a hold is active (round 4).
\*   AbandonCheck the change does not store the new sign-in when a logout overtook its hold.
EXTENDS Naturals

CONSTANTS Nesting, Compare, RenewGuard, Abandon, AbandonCheck, MaxRefreshes

VARIABLES access, refresh, valid, holds, pending, abandons,
          chg, chgHeld, chgEpoch, oth, othHeld, othEpoch,
          r, rToken, rOk, refreshes, loggedOut, stored
vars == <<access, refresh, valid, holds, pending, abandons,
          chg, chgHeld, chgEpoch, oth, othHeld, othEpoch,
          r, rToken, rOk, refreshes, loggedOut, stored>>

Tokens == {"none", "old", "new"}

GateOpen == IF Nesting = "count" THEN holds = 0 ELSE ~pending

Init ==
  /\ access = "old" /\ refresh = "old"
  /\ valid = {"old"}
  /\ holds = 0 /\ pending = FALSE /\ abandons = 0
  /\ chg = "idle" /\ chgHeld = FALSE /\ chgEpoch = 0
  /\ oth = "idle" /\ othHeld = FALSE /\ othEpoch = 0
  /\ r = "idle" /\ rToken = "none" /\ rOk = FALSE /\ refreshes = 0
  /\ loggedOut = FALSE
  /\ stored = FALSE

StartHold(isHeld, epoch) ==
  /\ holds' = IF Nesting = "count" THEN holds + 1 ELSE holds
  /\ pending' = IF Nesting = "overwrite" THEN TRUE ELSE pending

EndHold(isHeld, epoch) ==
  /\ holds' = IF Nesting = "count" /\ isHeld /\ epoch = abandons THEN holds - 1 ELSE holds
  /\ pending' = IF Nesting = "overwrite" /\ isHeld THEN FALSE ELSE pending

ChangePatch ==
  /\ chg = "idle" /\ ~loggedOut
  /\ StartHold(TRUE, abandons)
  /\ chg' = "patched" /\ chgHeld' = TRUE /\ chgEpoch' = abandons
  /\ valid' = valid \ {"old"}
  /\ UNCHANGED <<access, refresh, abandons, oth, othHeld, othEpoch,
                 r, rToken, rOk, refreshes, loggedOut, stored>>

ChangeSignIn ==
  /\ chg = "patched"
  /\ chg' = "signedIn"
  /\ valid' = IF loggedOut THEN valid ELSE valid \cup {"new"}
  /\ UNCHANGED <<access, refresh, holds, pending, abandons, chgHeld, chgEpoch,
                 oth, othHeld, othEpoch, r, rToken, rOk, refreshes, loggedOut, stored>>

ChangeStore ==
  /\ chg = "signedIn"
  /\ EndHold(chgHeld, chgEpoch)
  /\ chgHeld' = FALSE
  /\ IF AbandonCheck /\ chgEpoch # abandons
       THEN /\ chg' = "skipped"
            /\ UNCHANGED <<access, refresh, stored>>
       ELSE /\ chg' = "done"
            /\ access' = "new" /\ refresh' = "new"
            /\ stored' = TRUE
  /\ UNCHANGED <<valid, abandons, chgEpoch, oth, othHeld, othEpoch,
                 r, rToken, rOk, refreshes, loggedOut>>

ChangeTimeout ==
  /\ chg \in {"patched", "signedIn"} /\ chgHeld
  /\ EndHold(chgHeld, chgEpoch)
  /\ chgHeld' = FALSE
  /\ UNCHANGED <<access, refresh, valid, abandons, chg, chgEpoch,
                 oth, othHeld, othEpoch, r, rToken, rOk, refreshes, loggedOut, stored>>

OtherStart ==
  /\ oth = "idle"
  /\ StartHold(TRUE, abandons)
  /\ oth' = "held" /\ othHeld' = TRUE /\ othEpoch' = abandons
  /\ UNCHANGED <<access, refresh, valid, abandons, chg, chgHeld, chgEpoch,
                 r, rToken, rOk, refreshes, loggedOut, stored>>

OtherEnd ==
  /\ oth = "held"
  /\ EndHold(othHeld, othEpoch)
  /\ oth' = "done" /\ othHeld' = FALSE
  /\ UNCHANGED <<access, refresh, valid, abandons, chg, chgHeld, chgEpoch, othEpoch,
                 r, rToken, rOk, refreshes, loggedOut, stored>>

RefreshRead ==
  /\ r = "idle" /\ refreshes < MaxRefreshes
  /\ GateOpen
  /\ refresh # "none"
  /\ r' = "read" /\ rToken' = refresh
  /\ refreshes' = refreshes + 1
  /\ UNCHANGED <<access, refresh, valid, holds, pending, abandons,
                 chg, chgHeld, chgEpoch, oth, othHeld, othEpoch, rOk, loggedOut, stored>>

RefreshAnswer ==
  /\ r = "read"
  /\ r' = "answered" /\ rOk' = (rToken \in valid)
  /\ UNCHANGED <<access, refresh, valid, holds, pending, abandons,
                 chg, chgHeld, chgEpoch, oth, othHeld, othEpoch, rToken, refreshes, loggedOut, stored>>

Current == ~Compare \/ refresh = rToken

Renewing ==
  \/ chg \in {"patched", "signedIn"} /\ chgEpoch = abandons
  \/ oth = "held" /\ othEpoch = abandons

MayClear == IF RenewGuard THEN ~Renewing ELSE GateOpen

RefreshApply ==
  /\ r = "answered"
  /\ r' = "idle"
  /\ IF rOk
       THEN /\ access' = IF Current THEN rToken ELSE access
            /\ refresh' = refresh
       ELSE IF Current /\ MayClear
              THEN access' = "none" /\ refresh' = "none"
              ELSE UNCHANGED <<access, refresh>>
  /\ UNCHANGED <<valid, holds, pending, abandons, chg, chgHeld, chgEpoch,
                 oth, othHeld, othEpoch, rToken, rOk, refreshes, loggedOut, stored>>

Logout ==
  /\ ~loggedOut
  /\ loggedOut' = TRUE
  /\ valid' = {}
  /\ IF Abandon
       THEN /\ access' = "none" /\ refresh' = "none"
            /\ abandons' = abandons + 1
            /\ holds' = 0 /\ pending' = FALSE
       ELSE /\ IF GateOpen THEN access' = "none" /\ refresh' = "none" ELSE UNCHANGED <<access, refresh>>
            /\ UNCHANGED <<abandons, holds, pending>>
  /\ UNCHANGED <<chg, chgHeld, chgEpoch, oth, othHeld, othEpoch, r, rToken, rOk, refreshes, stored>>

Next ==
  \/ ChangePatch \/ ChangeSignIn \/ ChangeStore \/ ChangeTimeout
  \/ OtherStart \/ OtherEnd
  \/ RefreshRead \/ RefreshAnswer \/ RefreshApply
  \/ Logout

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ access \in Tokens /\ refresh \in Tokens /\ rToken \in Tokens
  /\ valid \subseteq {"old", "new"}
  /\ holds \in 0..2 /\ abandons \in 0..1
  /\ chg \in {"idle", "patched", "signedIn", "done", "skipped"}
  /\ oth \in {"idle", "held", "done"}
  /\ r \in {"idle", "read", "answered"}

NewSessionKept == stored /\ ~loggedOut => access = "new" /\ refresh = "new"

LogoutWins == loggedOut => access = "none" /\ refresh = "none"

ChangeNotUndone == chg \in {"patched", "signedIn"} /\ ~loggedOut => refresh # "none"

GateHeldDuringChange ==
  chg \in {"patched", "signedIn"} /\ chgHeld /\ chgEpoch = abandons => ~GateOpen
====
