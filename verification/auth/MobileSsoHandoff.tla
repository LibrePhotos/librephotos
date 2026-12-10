---- MODULE MobileSsoHandoff ----
\* Single sign-on of the mobile app: the victim's in-app browser signs in at the
\* identity provider, the server hands the app a one-time code, and the app
\* exchanges it for a session. The attacker has its own code_verifier and may
\* make the victim's browser start a sign-in it chose, and, with Intercept, has
\* a malicious app on the victim's phone that can receive redirects to the app
\* scheme in place of LibrePhotos.
\*   AppStart        : the app's MobileSSOStartView request
\*                     (apps/backend/api/views/sso.py) with its own
\*                     code_challenge and redirect_uri librephotos://login.
\*   Phish(t)        : the attacker's link to the same view with its own
\*                     code_challenge and redirect target t. With AllowList,
\*                     MobileSSOStartQuery.validate_redirect_uri ->
\*                     allowed_redirect (apps/backend/api/accounts/mobile_sso.py)
\*                     refuses every target that is not on MOBILE_SSO_REDIRECTS,
\*                     here the web address "evil"; remember_flow keeps the flow
\*                     in the browser's session.
\*   Finish(f)       : the victim's identity provider session completes the
\*                     sign-in; sso_finish -> pending_flow, issue_code (a
\*                     HandoffCode bound to the victim and the flow's challenge)
\*                     and app_redirect to the flow's target.
\*   Deliver(n)      : the phone hands a redirect to the app scheme to
\*                     LibrePhotos, or, with Intercept, to the malicious app.
\*   Exchange(p, n)  : MobileSSOTokenView -> redeem_code. With SingleUse the
\*                     code is burnt first (BlacklistedToken get_or_create, one
\*                     winner); with Pkce the SHA-256 of p's verifier must equal
\*                     the code's challenge. The app may send its code twice (a
\*                     lost answer).
\* Left out: the two-minute expiry, the ten-minute flow age and the password
\* fingerprint (tested in test_mobile_sso.py); a code is the victim's because
\* only the victim's browser holds the identity provider session.
EXTENDS Naturals, FiniteSets

CONSTANTS AllowList, Pkce, SingleUse, Intercept, PhishApp

Parties == {"app", "atk"}
Targets == {"app", "evil"}
MaxCodes == 3

VARIABLES flows, codes, nCodes, held, inbox, sessions, redeemed, attempts
vars == <<flows, codes, nCodes, held, inbox, sessions, redeemed, attempts>>

Codes == 1..MaxCodes
Flow == [challenge : Parties, target : Targets]

Init ==
  /\ flows = {}
  /\ codes = [n \in Codes |-> [challenge |-> "app", target |-> "app", used |-> FALSE]]
  /\ nCodes = 0
  /\ held = [p \in Parties |-> {}]
  /\ inbox = {}
  /\ sessions = [n \in Codes |-> {}]
  /\ redeemed = [n \in Codes |-> 0]
  /\ attempts = [n \in Codes |-> 0]

TypeOK ==
  /\ flows \subseteq Flow
  /\ nCodes \in 0..MaxCodes
  /\ \A p \in Parties : held[p] \subseteq 1..nCodes
  /\ inbox \subseteq 1..nCodes
  /\ \A n \in Codes : sessions[n] \subseteq Parties /\ attempts[n] \in 0..2 /\ redeemed[n] \in 0..2

Allowed(t) == ~AllowList \/ t = "app"

AppStart ==
  /\ [challenge |-> "app", target |-> "app"] \notin flows
  /\ flows' = flows \cup {[challenge |-> "app", target |-> "app"]}
  /\ UNCHANGED <<codes, nCodes, held, inbox, sessions, redeemed, attempts>>

Phish(t) ==
  /\ t = "evil" \/ PhishApp
  /\ Allowed(t)
  /\ [challenge |-> "atk", target |-> t] \notin flows
  /\ flows' = flows \cup {[challenge |-> "atk", target |-> t]}
  /\ UNCHANGED <<codes, nCodes, held, inbox, sessions, redeemed, attempts>>

Finish(f) ==
  /\ nCodes < MaxCodes
  /\ LET n == nCodes + 1 IN
     /\ nCodes' = n
     /\ codes' = [codes EXCEPT ![n] = [challenge |-> f.challenge, target |-> f.target, used |-> FALSE]]
     /\ IF f.target = "evil"
          THEN /\ held' = [held EXCEPT !["atk"] = @ \cup {n}]
               /\ UNCHANGED inbox
          ELSE /\ inbox' = inbox \cup {n}
               /\ UNCHANGED held
  /\ flows' = flows \ {f}
  /\ UNCHANGED <<sessions, redeemed, attempts>>

Deliver(n, p) ==
  /\ n \in inbox
  /\ p = "app" \/ Intercept
  /\ inbox' = inbox \ {n}
  /\ held' = [held EXCEPT ![p] = @ \cup {n}]
  /\ UNCHANGED <<flows, codes, nCodes, sessions, redeemed, attempts>>

Redeems(p, n) ==
  /\ ~(SingleUse /\ codes[n].used)
  /\ (Pkce => codes[n].challenge = p)

Exchange(p, n) ==
  /\ n \in held[p]
  /\ attempts[n] < 2
  /\ attempts' = [attempts EXCEPT ![n] = @ + 1]
  /\ codes' = [codes EXCEPT ![n].used = TRUE]
  /\ IF Redeems(p, n)
       THEN /\ sessions' = [sessions EXCEPT ![n] = @ \cup {p}]
            /\ redeemed' = [redeemed EXCEPT ![n] = @ + 1]
       ELSE UNCHANGED <<sessions, redeemed>>
  /\ UNCHANGED <<flows, nCodes, held, inbox>>

Next ==
  \/ AppStart
  \/ \E t \in Targets : Phish(t)
  \/ \E f \in flows : Finish(f)
  \/ \E n \in Codes, p \in Parties : Deliver(n, p)
  \/ \E p \in Parties, n \in Codes : Exchange(p, n)

Spec == Init /\ [][Next]_vars

AttackerHasNoSession == \A n \in Codes : "atk" \notin sessions[n]

OneSessionPerCode == \A n \in Codes : redeemed[n] <= 1
====
