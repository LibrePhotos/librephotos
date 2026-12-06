---- MODULE SsoLink ----
\* First SSO logins of one person (the victim, email x verified at the IdP)
\* against LibrePhotos accounts, while another local user (the squatter) can
\* type any email into their own profile.
\*   SetEmail     : PATCH /api/user/<own id>/ {"email": x}: UserSerializer.update
\*                  -> assign_email (apps/backend/api/serializers/user.py). A
\*                  self-edit by a user who is not staff leaves email_trusted
\*                  FALSE; sign-up (SignupUserSerializer) trusts only the first
\*                  admin's email.
\*   Lookup(f)    : SSOSocialAccountAdapter.pre_social_login -> _account_with_email
\*                  (apps/backend/api/accounts/adapters.py): the accounts with
\*                  email__iexact=x, refused when 2+ (email_ambiguous). With
\*                  Trusted, one untrusted match is refused (email_not_trusted);
\*                  without it, the one match is linked.
\*   Finish(f)    : link: _connect. With Recheck, it locks the row
\*                  (select_for_update, inside transaction.atomic()) and links
\*                  only when the account is still active, trusted and has the
\*                  address; then sociallogin.connect(request, user).
\*                  provision: SSOSocialAccountAdapter.save_user -> allauth
\*                  SocialLogin.save (user.save(), account.save()). With Lock,
\*                  save_user runs in transaction.atomic() under hold_signups()
\*                  and looks the email up again first, refusing when it now
\*                  matches (not_authenticated); the step is atomic because the
\*                  advisory lock (PostgreSQL) or the IMMEDIATE transaction
\*                  (SQLite) admits one provisioning at a time, and its lookup
\*                  runs after the other's commit.
\*   Deactivate(a): an admin turns the account off (ManageUser / Django admin).
\* f1, f2 are two first logins at once (two providers configured, or two
\* devices); a second insert of the same username fails when SameUsername.
EXTENDS Naturals, FiniteSets

CONSTANTS Trusted, Lock, SameUsername, Provisioning, Recheck

Flows == {"f1", "f2"}

VARIABLES email, owner, trusted, nAcc, pc, seen, linkedTo, active, badLink
vars == <<email, owner, trusted, nAcc, pc, seen, linkedTo, active, badLink>>

MaxAcc == 4
Accts == 1..MaxAcc

Init ==
  /\ nAcc = 1
  /\ owner = [a \in Accts |-> IF a = 1 THEN "squatter" ELSE "none"]
  /\ email = [a \in Accts |-> ""]
  /\ trusted = [a \in Accts |-> FALSE]
  /\ pc = [f \in Flows |-> "idle"]
  /\ seen = [f \in Flows |-> 0]
  /\ linkedTo = [f \in Flows |-> 0]
  /\ active = [a \in Accts |-> TRUE]
  /\ badLink = FALSE

AllMatches == {a \in 1..nAcc : email[a] = "x"}
StillLinkable(a) == active[a] /\ email[a] = "x" /\ (Trusted => trusted[a])
Matches == {a \in AllMatches : Trusted => trusted[a]}

SetEmail ==
  /\ email[1] = ""
  /\ email' = [email EXCEPT ![1] = "x"]
  /\ UNCHANGED <<owner, trusted, nAcc, pc, seen, linkedTo, active, badLink>>

Deactivate(a) ==
  /\ a <= nAcc
  /\ active[a]
  /\ active' = [active EXCEPT ![a] = FALSE]
  /\ UNCHANGED <<email, owner, trusted, nAcc, pc, seen, linkedTo, badLink>>

Lookup(f) ==
  /\ pc[f] = "idle"
  /\ IF Cardinality(AllMatches) > 1
       THEN /\ pc' = [pc EXCEPT ![f] = "refused"] /\ seen' = seen
       ELSE IF Cardinality(AllMatches) = 1
         THEN IF Cardinality(Matches) = 1 /\ active[CHOOSE a \in Matches : TRUE]
                THEN /\ pc' = [pc EXCEPT ![f] = "link"]
                     /\ seen' = [seen EXCEPT ![f] = CHOOSE a \in Matches : TRUE]
                ELSE /\ pc' = [pc EXCEPT ![f] = "refused"] /\ seen' = seen
         ELSE IF Provisioning
           THEN /\ pc' = [pc EXCEPT ![f] = "provision"] /\ seen' = seen
           ELSE /\ pc' = [pc EXCEPT ![f] = "refused"] /\ seen' = seen
  /\ UNCHANGED <<email, owner, trusted, nAcc, linkedTo, active, badLink>>

MayInsert ==
  /\ nAcc < MaxAcc
  /\ ~(SameUsername /\ \E a \in 2..nAcc : owner[a] = "victim")
  /\ (Lock => AllMatches = {})

Finish(f) ==
  /\ pc[f] \in {"link", "provision", "refused"}
  /\ IF pc[f] = "link"
       THEN IF Recheck => StillLinkable(seen[f])
              THEN /\ linkedTo' = [linkedTo EXCEPT ![f] = seen[f]]
                   /\ badLink' = (badLink \/ ~active[seen[f]])
                   /\ UNCHANGED <<email, owner, trusted, nAcc>>
              ELSE UNCHANGED <<email, owner, trusted, nAcc, linkedTo, badLink>>
       ELSE IF pc[f] = "provision" /\ MayInsert
         THEN /\ nAcc' = nAcc + 1
              /\ owner' = [owner EXCEPT ![nAcc + 1] = "victim"]
              /\ email' = [email EXCEPT ![nAcc + 1] = "x"]
              /\ trusted' = [trusted EXCEPT ![nAcc + 1] = TRUE]
              /\ linkedTo' = [linkedTo EXCEPT ![f] = nAcc + 1]
              /\ UNCHANGED badLink
         ELSE UNCHANGED <<email, owner, trusted, nAcc, linkedTo, badLink>>
  /\ pc' = [pc EXCEPT ![f] = "done"]
  /\ UNCHANGED <<seen, active>>

Crash(f) ==
  /\ pc[f] \in {"link", "provision", "refused"}
  /\ pc' = [pc EXCEPT ![f] = "done"]
  /\ UNCHANGED <<email, owner, trusted, nAcc, seen, linkedTo, active, badLink>>

Next ==
  \/ SetEmail
  \/ \E a \in Accts : Deactivate(a)
  \/ \E f \in Flows : Lookup(f) \/ Finish(f) \/ Crash(f)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ nAcc \in 1..MaxAcc
  /\ pc \in [Flows -> {"idle", "link", "provision", "refused", "done"}]

\* The victim's IdP identity only ever opens the victim's own account.
NoCapture == \A f \in Flows : linkedTo[f] # 0 => owner[linkedTo[f]] = "victim"

\* A first SSO login never makes a second account for an email that has one.
NoDuplicate == Cardinality({a \in 1..nAcc : owner[a] = "victim"}) <= 1

\* An identity is never linked to an account deactivated before the link.
NoLinkToInactive == ~badLink
====
