---------------------------- MODULE UsernameCase ----------------------------
(* Usernames that differ only in case: who gets one, and whom signing in     *)
(* with one finds. apps/backend/api/accounts/usernames.py                    *)
(*  Hold    : hold_signups; with Locked.                                     *)
(*  Check   : is_taken: is there another account of this name? Fold = TRUE   *)
(*            compares names whatever their case (folded), FALSE the exact   *)
(*            name. A rename leaves out the account itself (ExceptSelf).     *)
(*  Write   : the INSERT or UPDATE and the commit. The database only refuses *)
(*            the exact name (clash, a 500).                                 *)
(* Requests that create: open sign-up and first-time setup                   *)
(* (SignupUserSerializer), an admin adding a user (UserSerializer),          *)
(* createadmin, createuser, and an SSO login's first account (which takes    *)
(* another name instead of being refused). Requests that rename: an admin    *)
(* (ManageUserSerializer) and the Django admin (UserForm).                   *)
(* Update : createuser --update. The account whose password it sets is the  *)
(* first of accounts_named(typed name): the exact name first, then the       *)
(* lower-case one, then the oldest. ExactFirst = FALSE looks up the folded   *)
(* name instead (the code of 1.7.0), which hands the password of "Bob" to    *)
(* "bob" whenever both exist.                                                *)
(* AdminUpdate : createadmin --update. A superuser of that name comes first, *)
(* in the same order. AdminExact = FALSE looks the folded name up instead    *)
(* (the code of 1.7.0), which hands the password of "Bob" to "bob" when both *)
(* are superusers.                                                           *)
(*                                                                           *)
(* SignIn is the two AUTHENTICATION_BACKENDS that the token endpoint, Basic  *)
(* auth and the Django admin's login share: ModelBackend looks for the exact *)
(* name; then AnyCaseUsernameBackend (TryAll = TRUE) tries the password on   *)
(* every account of that name whatever its case: the lower-case one first,   *)
(* then the oldest. TryAll = FALSE is allauth's backend, which signs nobody  *)
(* in when two accounts match.                                               *)
(*                                                                           *)
(* Old : the accounts a server starts with; ids count up, so the older one   *)
(* has the smaller id. Names with capitals come from createadmin of the old  *)
(* single-container image, the Django admin and API sign-ups.                *)
EXTENDS Naturals, FiniteSets
CONSTANTS Creators, Renamers, Pair, Fold, ExceptSelf, Locked, TryAll, ExactFirst, AdminExact
Requests == Creators \cup Renamers
Updaters == {"u1"}
None == "none"
BobNames == {"Bob", "BOB", "bob"}
Wanted == BobNames \cup {"Zoe", "zoe"}
Names == Wanted \cup {"Eve", "eve"}
Lower(n) == IF n \in BobNames THEN "bob"
            ELSE IF n \in {"Zoe", "zoe"} THEN "zoe" ELSE "eve"
Alike(m, n) == Lower(m) = Lower(n)
Passwords == {"bobs", "eves", "shared"}
Account(i, n, p, adm) == [id |-> i, name |-> n, pw |-> p, adm |-> adm]

VARIABLES accounts, pc, want, target, lock, clash, refusedFree, typed, updated, missed, adminUpdated, adminMissed
vars == <<accounts, pc, want, target, lock, clash, refusedFree, typed, updated, missed, adminUpdated, adminMissed>>
updateVars == <<typed, updated, missed>>
adminVars == <<adminUpdated, adminMissed>>

Old == {Account(1, "Bob", "bobs", TRUE), Account(2, "Eve", "eves", FALSE)}
       \cup IF Pair THEN {Account(3, "bob", "shared", TRUE), Account(4, "BOB", "shared", FALSE)}
                    ELSE {}
OldIds == {a.id : a \in Old}

TypeOK == /\ \A a \in accounts : a.id \in 1..(4 + Cardinality(Creators))
                                 /\ a.name \in Names /\ a.pw \in Passwords
                                 /\ a.adm \in BOOLEAN
          /\ pc \in [Requests -> {"hold", "check", "write", "done", "refused"}]
          /\ want \in [Requests -> Wanted]
          /\ target \in [Renamers -> OldIds]
          /\ lock \in Requests \cup {None}
          /\ clash \in BOOLEAN /\ refusedFree \in BOOLEAN
          /\ typed \in [Updaters -> Wanted]
          /\ updated \in [Updaters -> BOOLEAN] /\ missed \in BOOLEAN
          /\ adminUpdated \in [Updaters -> BOOLEAN] /\ adminMissed \in BOOLEAN

Init == /\ accounts = Old /\ pc = [r \in Requests |-> "hold"]
        /\ want \in [Requests -> Wanted] /\ target \in [Renamers -> OldIds]
        /\ lock = None /\ clash = FALSE /\ refusedFree = FALSE
        /\ typed \in [Updaters -> Wanted]
        /\ updated = [u \in Updaters |-> FALSE] /\ missed = FALSE
        /\ adminUpdated = [u \in Updaters |-> FALSE] /\ adminMissed = FALSE

Stored(r) == IF Fold THEN Lower(want[r]) ELSE want[r]
Self(r) == IF r \in Renamers THEN {a \in accounts : a.id = target[r]} ELSE {}
Others(r) == IF ExceptSelf THEN accounts \ Self(r) ELSE accounts
Taken(r) == \E a \in Others(r) : IF Fold THEN Alike(a.name, want[r])
                                         ELSE a.name = want[r]
Go(r, to) == pc' = [pc EXCEPT ![r] = to]
Release(r) == lock' = IF lock = r THEN None ELSE lock

Hold(r) == /\ pc[r] = "hold" /\ (Locked => lock = None)
           /\ lock' = (IF Locked THEN r ELSE lock) /\ Go(r, "check")
           /\ UNCHANGED <<accounts, want, target, clash, refusedFree, updateVars, adminVars>>
Check(r) ==
  /\ pc[r] = "check"
  /\ IF Taken(r)
     THEN /\ Go(r, "refused") /\ Release(r)
          /\ refusedFree' = (refusedFree \/
               ~\E a \in accounts \ Self(r) : Alike(a.name, want[r]))
     ELSE Go(r, "write") /\ UNCHANGED <<lock, refusedFree>>
  /\ UNCHANGED <<accounts, want, target, clash, updateVars, adminVars>>
NextId == 1 + (CHOOSE m \in {a.id : a \in accounts} :
                 \A a \in accounts : a.id <= m)
Write(r) ==
  /\ pc[r] = "write" /\ Release(r)
  /\ IF \E a \in accounts \ Self(r) : a.name = Stored(r)
     THEN clash' = TRUE /\ Go(r, "refused") /\ UNCHANGED accounts
     ELSE /\ Go(r, "done") /\ UNCHANGED clash
          /\ IF r \in Renamers
             THEN accounts' = {IF a.id = target[r] THEN [a EXCEPT !.name = Stored(r)]
                                                   ELSE a : a \in accounts}
             ELSE \E p \in {"eves", "shared"} :
                    accounts' = accounts \cup {Account(NextId, Stored(r), p, FALSE)}
  /\ UNCHANGED <<want, target, refusedFree, updateVars, adminVars>>

Step(r) == Hold(r) \/ Check(r) \/ Write(r)

Looked(u) == IF ExactFirst THEN typed[u] ELSE Lower(typed[u])
Rank(a, u) == (IF a.name # Looked(u) THEN 100 ELSE 0)
              + (IF a.name # Lower(Looked(u)) THEN 10 ELSE 0) + a.id
Matches(u) == {a \in accounts : Alike(a.name, typed[u])}
Chosen(u) == CHOOSE a \in Matches(u) : \A b \in Matches(u) : Rank(a, u) <= Rank(b, u)
Update(u) ==
  /\ ~updated[u]
  /\ updated' = [updated EXCEPT ![u] = TRUE]
  /\ missed' = (missed \/ (Matches(u) # {} /\
                 (\E a \in accounts : a.name = typed[u]) /\ Chosen(u).name # typed[u]))
  /\ UNCHANGED <<accounts, pc, want, target, lock, clash, refusedFree, typed, adminVars>>

AdminLooked(u) == IF AdminExact THEN typed[u] ELSE Lower(typed[u])
AdminRank(a, u) == (IF a.name # AdminLooked(u) THEN 100 ELSE 0)
                   + (IF a.name # Lower(AdminLooked(u)) THEN 10 ELSE 0) + a.id
AdminMatches(u) == {a \in accounts : Alike(a.name, typed[u])}
AdminPool(u) == LET admins == {a \in AdminMatches(u) : a.adm}
                IN IF admins # {} THEN admins ELSE AdminMatches(u)
AdminChosen(u) == CHOOSE a \in AdminPool(u) :
                    \A b \in AdminPool(u) : AdminRank(a, u) <= AdminRank(b, u)
AdminUpdate(u) ==
  /\ ~adminUpdated[u]
  /\ adminUpdated' = [adminUpdated EXCEPT ![u] = TRUE]
  /\ adminMissed' = (adminMissed \/ (AdminMatches(u) # {} /\
       (\E a \in accounts : a.adm /\ a.name = typed[u]) /\
       AdminChosen(u).name # typed[u]))
  /\ UNCHANGED <<accounts, pc, want, target, lock, clash, refusedFree, updateVars>>

Next == (\E r \in Requests : Step(r)) \/ (\E u \in Updaters : Update(u) \/ AdminUpdate(u))
Spec == Init /\ [][Next]_vars /\ (\A r \in Requests : WF_vars(Step(r)))
        /\ \A u \in Updaters : WF_vars(Update(u)) /\ WF_vars(AdminUpdate(u))

SignIn(typed, pw) ==
  LET exact == {a \in accounts : a.name = typed /\ a.pw = pw}
      alike == {a \in accounts : Alike(a.name, typed)}
      right == {a \in alike : a.pw = pw}
      lower == {a \in right : a.name = Lower(typed)}
  IN IF exact # {} THEN exact
     ELSE IF ~TryAll THEN (IF Cardinality(alike) = 1 THEN right ELSE {})
     ELSE IF lower # {} THEN lower
     ELSE {a \in right : \A b \in right : a.id <= b.id}

(* With their name in any case and their password, people get into their own *)
(* account, whoever else signed up, unless an account of the same name has   *)
(* the same password.                                                        *)
OwnerCanSignIn ==
  \A a \in accounts : \A typed \in {n \in Names : Alike(n, a.name)} :
    (\A b \in accounts \ {a} : Alike(a.name, b.name) => b.pw # a.pw)
      => SignIn(typed, a.pw) = {a}
(* The exact name always finds its own account.                              *)
ExactNameFindsItsAccount == \A a \in accounts : SignIn(a.name, a.pw) = {a}
(* Two accounts of one name exist only where the server started with them.   *)
NoNewPair == \A a, b \in accounts :
  (a # b /\ Alike(a.name, b.name)) => a.id \in OldIds /\ b.id \in OldIds
                                      /\ Pair /\ Lower(a.name) = "bob"
(* A name that is taken is told, not a broken unique constraint.             *)
NameClashIsToldSo == ~clash
(* Nobody is refused a name no other account has, their own included.        *)
OwnNameInAnotherCase == ~refusedFree
(* createuser --update sets the password of the account whose name was      *)
(* typed whenever there is one.                                              *)
UpdateKeepsTheTypedAccount == ~missed
(* createadmin --update sets the password of the superuser whose name was   *)
(* typed whenever there is one.                                             *)
AdminUpdateKeepsTheTypedAccount == ~adminMissed
EveryRequestEnds == \A r \in Requests : <>(pc[r] \in {"done", "refused"})
=============================================================================
