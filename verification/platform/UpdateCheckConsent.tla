--------------------------- MODULE UpdateCheckConsent ---------------------------
(* Whether the update check counts this server at stats.librephotos.app:     *)
(* only after an admin said yes, in the one-time question or with the Site   *)
(* settings switch, while checks run at the same time.                       *)
(*  Load   : an admin's app reads the site settings; the question shows while *)
(*           UPDATE_CHECK_COUNT_ASKED is false (two admins can both see it). *)
(*  Choose : Yes and No post update_check_count; closing the dialog posts    *)
(*           update_check_count_asked only.                                  *)
(*  Count  : the view writes UPDATE_CHECK_COUNT (its own row).               *)
(*  Asked  : then UPDATE_CHECK_COUNT_ASKED = True; a crash between the two   *)
(*           writes leaves the question unanswered.                          *)
(*  Flip   : later, the Site settings switch posts the other value.          *)
(*  Read   : a check reads UPDATE_CHECK_COUNT (update_check_counts).         *)
(*  Send   : stats.librephotos.app with the id when it read true, else       *)
(*           github.com without it.                                          *)
(* DefaultYes = FALSE: the constance default since 1.8.0. TRUE: #3354's      *)
(* draft, which counted every server unless an admin turned it off.          *)
EXTENDS Naturals
CONSTANTS Admins, Checkers, DefaultYes
VARIABLES count, asked, admin, choice, flipped, seen, sent, yesEver
vars == <<count, asked, admin, choice, flipped, seen, sent, yesEver>>
AdminPc == {"load", "prompt", "count", "asked", "done"}
CheckPc == {"read", "send", "stats", "github"}
TypeOK == /\ count \in BOOLEAN /\ asked \in BOOLEAN /\ yesEver \in BOOLEAN
          /\ admin \in [Admins -> AdminPc]
          /\ choice \in [Admins -> BOOLEAN]
          /\ flipped \in [Admins -> BOOLEAN]
          /\ seen \in [Checkers -> BOOLEAN]
          /\ sent \in [Checkers -> CheckPc]
Init == /\ count = DefaultYes
        /\ asked = FALSE
        /\ yesEver = FALSE
        /\ admin = [a \in Admins |-> "load"]
        /\ choice = [a \in Admins |-> FALSE]
        /\ flipped = [a \in Admins |-> FALSE]
        /\ seen = [c \in Checkers |-> FALSE]
        /\ sent = [c \in Checkers |-> "read"]
Checks == UNCHANGED <<seen, sent>>
Load(a) == /\ admin[a] = "load"
           /\ admin' = [admin EXCEPT ![a] = IF asked THEN "done" ELSE "prompt"]
           /\ UNCHANGED <<count, asked, choice, flipped, yesEver>> /\ Checks
Answer(a) == /\ admin[a] = "prompt"
             /\ \E yes \in BOOLEAN :
                  /\ choice' = [choice EXCEPT ![a] = yes]
                  /\ admin' = [admin EXCEPT ![a] = "count"]
             /\ UNCHANGED <<count, asked, flipped, yesEver>> /\ Checks
Close(a) == /\ admin[a] = "prompt"
            /\ admin' = [admin EXCEPT ![a] = "asked"]
            /\ UNCHANGED <<count, asked, choice, flipped, yesEver>> /\ Checks
Count(a) == /\ admin[a] = "count"
            /\ count' = choice[a]
            /\ yesEver' = (yesEver \/ choice[a])
            /\ admin' = [admin EXCEPT ![a] = "asked"]
            /\ UNCHANGED <<asked, choice, flipped>> /\ Checks
Crash(a) == /\ admin[a] = "asked"
            /\ admin' = [admin EXCEPT ![a] = "done"]
            /\ UNCHANGED <<count, asked, choice, flipped, yesEver>> /\ Checks
Asked(a) == /\ admin[a] = "asked"
            /\ asked' = TRUE
            /\ admin' = [admin EXCEPT ![a] = "done"]
            /\ UNCHANGED <<count, choice, flipped, yesEver>> /\ Checks
Flip(a) == /\ admin[a] = "done" /\ ~flipped[a]
           /\ flipped' = [flipped EXCEPT ![a] = TRUE]
           /\ choice' = [choice EXCEPT ![a] = ~count]
           /\ admin' = [admin EXCEPT ![a] = "count"]
           /\ UNCHANGED <<count, asked, yesEver>> /\ Checks
Read(c) == /\ sent[c] = "read"
           /\ seen' = [seen EXCEPT ![c] = count]
           /\ sent' = [sent EXCEPT ![c] = "send"]
           /\ UNCHANGED <<count, asked, admin, choice, flipped, yesEver>>
Send(c) == /\ sent[c] = "send"
           /\ sent' = [sent EXCEPT ![c] = IF seen[c] THEN "stats" ELSE "github"]
           /\ UNCHANGED <<count, asked, admin, choice, flipped, seen, yesEver>>
Next == \/ \E a \in Admins : Load(a) \/ Answer(a) \/ Close(a) \/ Count(a) \/ Crash(a) \/ Asked(a) \/ Flip(a)
        \/ \E c \in Checkers : Read(c) \/ Send(c)
Spec == Init /\ [][Next]_vars
(* A check counts the server only after an admin said yes.                   *)
CountedOnlyAfterYes == \A c \in Checkers : sent[c] = "stats" => yesEver
(* A question closed or answered no, and never answered yes, counts nothing. *)
ClosedIsNo == asked /\ ~yesEver => ~count
(* A check that read the switch off sends no id.                             *)
OffSendsNoId == \A c \in Checkers : sent[c] = "stats" => seen[c]
=============================================================================
