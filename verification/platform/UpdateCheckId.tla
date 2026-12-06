---------------------------- MODULE UpdateCheckId ----------------------------
(* The random id the update check sends to stats.librephotos.app, made by   *)
(* the first check that finds none, while other checks run at the same time *)
(* (the daily schedule in several workers, the tray's Check for updates).   *)
(*  Read   : config.UPDATE_CHECK_ID. SiteSettingsBackend.get inserts the     *)
(*           default "" when there is no row and reads again (SettingDefault *)
(*           proves that step).                                             *)
(*  Decide : a 32-character hex id is sent as it is.                        *)
(*  Replace: anything else is replaced by a new uuid4 hex. Cas = TRUE:       *)
(*           replace_setting, one UPDATE ... WHERE value = what was read.    *)
(*           FALSE: a plain config.UPDATE_CHECK_ID = new, the obvious code.  *)
(*  Reread : the id is read again and that one is sent.                     *)
EXTENDS Naturals, FiniteSets
CONSTANTS Checkers, Cas
VARIABLES row, pc, seen, sent
vars == <<row, pc, seen, sent>>
None == 99
Empty == 0
Garbage == 98
Ids == 1..Cardinality(Checkers)
Fresh == CHOOSE f \in [Checkers -> Ids] : \A a, b \in Checkers : a # b => f[a] # f[b]
Valid(v) == v \in Ids
TypeOK == /\ row \in Ids \cup {None, Empty, Garbage}
          /\ pc \in [Checkers -> {"read", "decide", "replace", "reread", "done"}]
          /\ seen \in [Checkers -> Ids \cup {None, Empty, Garbage}]
          /\ sent \in [Checkers -> Ids \cup {None, Empty, Garbage}]
Init == /\ row \in {None, Empty, Garbage}
        /\ pc = [c \in Checkers |-> "read"]
        /\ seen = [c \in Checkers |-> None]
        /\ sent = [c \in Checkers |-> None]
Read(c) == /\ pc[c] = "read"
           /\ row' = IF row = None THEN Empty ELSE row
           /\ seen' = [seen EXCEPT ![c] = row']
           /\ pc' = [pc EXCEPT ![c] = "decide"]
           /\ UNCHANGED sent
Decide(c) == /\ pc[c] = "decide"
             /\ IF Valid(seen[c])
                THEN /\ sent' = [sent EXCEPT ![c] = seen[c]]
                     /\ pc' = [pc EXCEPT ![c] = "done"]
                ELSE /\ pc' = [pc EXCEPT ![c] = "replace"]
                     /\ UNCHANGED sent
             /\ UNCHANGED <<row, seen>>
Replace(c) == /\ pc[c] = "replace"
              /\ row' = IF Cas /\ row # seen[c] THEN row ELSE Fresh[c]
              /\ pc' = [pc EXCEPT ![c] = "reread"]
              /\ UNCHANGED <<seen, sent>>
Reread(c) == /\ pc[c] = "reread"
             /\ sent' = [sent EXCEPT ![c] = row]
             /\ pc' = [pc EXCEPT ![c] = "done"]
             /\ UNCHANGED <<row, seen>>
Step(c) == Read(c) \/ Decide(c) \/ Replace(c) \/ Reread(c)
Next == \E c \in Checkers : Step(c)
Spec == Init /\ [][Next]_vars /\ \A c \in Checkers : WF_vars(Step(c))
(* Every check that finished sent an id, and all of them sent the same one. *)
OneId == \A a, b \in Checkers :
           pc[a] = "done" /\ pc[b] = "done" => Valid(sent[a]) /\ sent[a] = sent[b]
(* The id a finished check sent is the one stored, so tomorrow's check      *)
(* sends it again.                                                          *)
SentIsStored == \A c \in Checkers : pc[c] = "done" => row = sent[c]
(* Every check finishes.                                                    *)
AllSend == <>(\A c \in Checkers : pc[c] = "done")
=============================================================================
