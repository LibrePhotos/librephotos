---------------------------- MODULE UpdateCheckOptOut ----------------------------
(* The Count this server switch: on by default, and once an admin turns it  *)
(* off, a check that starts afterwards sends no id to stats.librephotos.app. *)
(*  Flip : the Site settings switch posts the other value; the view writes   *)
(*         UPDATE_CHECK_COUNT (its own row).                                 *)
(*  Read : a check reads the switch (update_check_counts in fetch_counted).  *)
(*         Cached = FALSE: constance's database row, read every time.        *)
(*         TRUE: a copy each worker keeps from its start, like a settings    *)
(*         cache would.                                                      *)
(*  Send : stats.librephotos.app with the id when it read on, else github.com *)
(*         without it.                                                       *)
EXTENDS Naturals
CONSTANTS Checkers, MaxFlips, Cached
VARIABLES row, cache, flips, rowAtRead, seen, pc
vars == <<row, cache, flips, rowAtRead, seen, pc>>
TypeOK == /\ row \in BOOLEAN /\ cache \in BOOLEAN /\ flips \in 0..MaxFlips
          /\ rowAtRead \in [Checkers -> BOOLEAN]
          /\ seen \in [Checkers -> BOOLEAN]
          /\ pc \in [Checkers -> {"read", "send", "stats", "github"}]
Init == /\ row = TRUE
        /\ cache = row
        /\ flips = 0
        /\ rowAtRead = [c \in Checkers |-> FALSE]
        /\ seen = [c \in Checkers |-> FALSE]
        /\ pc = [c \in Checkers |-> "read"]
Flip == /\ flips < MaxFlips
        /\ row' = ~row
        /\ flips' = flips + 1
        /\ UNCHANGED <<cache, rowAtRead, seen, pc>>
Read(c) == /\ pc[c] = "read"
           /\ rowAtRead' = [rowAtRead EXCEPT ![c] = row]
           /\ seen' = [seen EXCEPT ![c] = IF Cached THEN cache ELSE row]
           /\ pc' = [pc EXCEPT ![c] = "send"]
           /\ UNCHANGED <<row, cache, flips>>
Send(c) == /\ pc[c] = "send"
           /\ pc' = [pc EXCEPT ![c] = IF seen[c] THEN "stats" ELSE "github"]
           /\ UNCHANGED <<row, cache, flips, rowAtRead, seen>>
Next == Flip \/ \E c \in Checkers : Read(c) \/ Send(c)
Spec == Init /\ [][Next]_vars
(* A check that started while the switch was off sends no id.               *)
OffSendsNoId == \A c \in Checkers : pc[c] = "stats" => rowAtRead[c]
(* A check that started while it was on counts the server.                  *)
OnCounts == \A c \in Checkers : pc[c] = "github" => ~rowAtRead[c]
=============================================================================
