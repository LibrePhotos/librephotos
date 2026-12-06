------------------------------- MODULE SignUp -------------------------------
(* First-time setup, sign-ups and the registration switch at the same time.  *)
(* apps/backend/api/serializers/user.py SignupUserSerializer                 *)
(*  Permit  : IsAdminOrFirstTimeSetupOrRegistrationAllowed and               *)
(*            validate_username: no admin yet or sign-ups open, and the name *)
(*            free; before the lock.                                         *)
(*  Hold    : hold_signups (a PostgreSQL advisory lock until the commit;     *)
(*            SQLite's BEGIN IMMEDIATE); with Locked.                        *)
(*  Decide  : _account_to_write asks the permission and the name again (with *)
(*            Recheck), then: is there a superuser yet?                      *)
(*  Insert  : one INSERT and the commit; a name taken meanwhile breaks the   *)
(*            unique constraint (a 500, counted in clash).                   *)
(*  CreateAdmin : manage.py createadmin, an operator's command: under the    *)
(*            same lock, always a superuser of its own.                      *)
(*  SsoCreate : SSOSocialAccountAdapter.save_user: a verified SSO login's    *)
(*            account, under the same lock, never a superuser.               *)
(*  Close   : an admin turns ALLOW_REGISTRATION off; read from the database  *)
(*            on every use, no copy.                                         *)
(*  Kill    : the worker process dies before the commit: nothing is written. *)
(* Email: a sign-up's address is trusted only for the first admin            *)
(* (user.email_trusted); SsoLink has who may link by it.                     *)
(* TwoStep = TRUE is the code before 1.2: the row first, the password hash   *)
(* and the superuser flag in a second write, so a kill between the two left  *)
(* a name nobody could use and no admin.                                     *)
EXTENDS Naturals, FiniteSets
CONSTANTS Signups, Names, Open, Operator, Sso, Locked, Recheck, TwoStep, MaxKills
None == "none"
VARIABLES pc, name, lock, taken, admins, plain, open, first, badInsert, clash,
          operator, sso, kills
vars == <<pc, name, lock, taken, admins, plain, open, first, badInsert, clash,
          operator, sso, kills>>

TypeOK == /\ pc \in [Signups -> {"permit", "hold", "decide", "insert", "finish",
                                 "done", "refused"}]
          /\ name \in [Signups -> Names] /\ lock \in Signups \cup {None, "sso"}
          /\ taken \subseteq Names \cup {"op", "idp"}
          /\ admins \subseteq Signups \cup {"op"} /\ plain \subseteq Signups \cup {"idp"}
          /\ open \in BOOLEAN /\ first \in [Signups -> BOOLEAN]
          /\ badInsert \in BOOLEAN /\ clash \in BOOLEAN
          /\ operator \in BOOLEAN /\ sso \in BOOLEAN /\ kills \in 0..MaxKills

Init == /\ pc = [p \in Signups |-> "permit"] /\ name \in [Signups -> Names]
        /\ lock = None /\ taken = {} /\ admins = {} /\ plain = {} /\ open = Open
        /\ first = [p \in Signups |-> FALSE] /\ badInsert = FALSE /\ clash = FALSE
        /\ operator = Operator /\ sso = Sso /\ kills = 0

Go(p, to) == pc' = [pc EXCEPT ![p] = to]
MaySignUp == admins = {} \/ open
Free(p) == name[p] \notin taken
Release(p) == lock' = IF lock = p THEN None ELSE lock

Permit(p) == /\ pc[p] = "permit"
             /\ Go(p, IF MaySignUp /\ Free(p) THEN "hold" ELSE "refused")
             /\ UNCHANGED <<name, lock, taken, admins, plain, open, first,
                            badInsert, clash, operator, sso, kills>>
Hold(p) == /\ pc[p] = "hold" /\ (Locked => lock = None)
           /\ lock' = (IF Locked THEN p ELSE lock) /\ Go(p, "decide")
           /\ UNCHANGED <<name, taken, admins, plain, open, first, badInsert,
                          clash, operator, sso, kills>>
Decide(p) ==
  /\ pc[p] = "decide"
  /\ IF Recheck /\ ~(MaySignUp /\ Free(p))
     THEN Go(p, "refused") /\ Release(p) /\ UNCHANGED <<first, badInsert>>
     ELSE /\ Go(p, "insert") /\ UNCHANGED lock
          /\ first' = [first EXCEPT ![p] = admins = {}]
          /\ badInsert' = (badInsert \/ ~MaySignUp)
  /\ UNCHANGED <<name, taken, admins, plain, open, clash, operator, sso, kills>>
Insert(p) ==
  /\ pc[p] = "insert"
  /\ IF ~Free(p)
     THEN /\ clash' = TRUE /\ Go(p, "refused") /\ Release(p)
          /\ UNCHANGED <<taken, admins, plain>>
     ELSE /\ taken' = taken \cup {name[p]} /\ UNCHANGED clash
          /\ IF TwoStep
             THEN Go(p, "finish") /\ UNCHANGED <<lock, admins, plain>>
             ELSE /\ Go(p, "done") /\ Release(p)
                  /\ admins' = IF first[p] THEN admins \cup {p} ELSE admins
                  /\ plain' = IF first[p] THEN plain ELSE plain \cup {p}
  /\ UNCHANGED <<name, open, first, badInsert, operator, sso, kills>>
FinishSecondWrite(p) ==
  /\ pc[p] = "finish" /\ Go(p, "done") /\ Release(p)
  /\ admins' = IF first[p] THEN admins \cup {p} ELSE admins
  /\ plain' = IF first[p] THEN plain ELSE plain \cup {p}
  /\ UNCHANGED <<name, taken, open, first, badInsert, clash, operator, sso, kills>>

(* The person tries again after a kill.                                      *)
Kill(p) == /\ pc[p] \in {"hold", "decide", "insert", "finish"} /\ kills < MaxKills
           /\ kills' = kills + 1 /\ Go(p, "permit") /\ Release(p)
           /\ UNCHANGED <<name, taken, admins, plain, open, first, badInsert,
                          clash, operator, sso>>

CreateAdmin == /\ operator /\ lock = None /\ operator' = FALSE
               /\ admins' = admins \cup {"op"} /\ taken' = taken \cup {"op"}
               /\ UNCHANGED <<pc, name, lock, plain, open, first, badInsert,
                              clash, sso, kills>>
SsoCreate == /\ sso /\ lock = None /\ sso' = FALSE
             /\ plain' = plain \cup {"idp"} /\ taken' = taken \cup {"idp"}
             /\ UNCHANGED <<pc, name, lock, admins, open, first, badInsert,
                            clash, operator, kills>>
Close == /\ open /\ admins # {} /\ open' = FALSE
         /\ UNCHANGED <<pc, name, lock, taken, admins, plain, first, badInsert,
                        clash, operator, sso, kills>>

Step(p) == Permit(p) \/ Hold(p) \/ Decide(p) \/ Insert(p) \/ FinishSecondWrite(p)
Next == (\E p \in Signups : Step(p) \/ Kill(p)) \/ CreateAdmin \/ SsoCreate \/ Close
Spec == Init /\ [][Next]_vars /\ \A p \in Signups : WF_vars(Step(p))

(* At most one sign-up becomes an admin: the first of them.                  *)
OneAdminBySignUp == Cardinality(admins \cap Signups) <= 1
(* Nobody who was not allowed to when the account was decided gets one: not  *)
(* after another finished the setup, nor after registration was turned off.  *)
OnlyWhileAllowed == ~badInsert
(* Two sign-ups for one name: the second is told, it is not an error.        *)
NameClashIsToldSo == ~clash
(* The setup ends with an admin.                                             *)
SetupEnds == <>(admins # {})
=============================================================================
