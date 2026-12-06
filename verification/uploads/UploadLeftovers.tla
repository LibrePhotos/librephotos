--------------------------- MODULE UploadLeftovers ---------------------------
(* What a killed completion leaves in the upload folder, and the sweep that  *)
(* removes it. Two completions into one upload folder, each publishing at a  *)
(* name of its own (UploadComplete models the names they share).             *)
(* apps/backend/chunked_upload/views.py ChunkedUploadCompleteView._post,     *)
(* apps/backend/api/views/upload.py UploadPhotosChunkedComplete and          *)
(* apps/backend/api/photos/upload_leftovers.py remove_upload_leftovers.      *)
(*  Claim   : claim_completion, UPLOADING to COMPLETE in an update of its    *)
(*            own, committed before anything is written to the folder.       *)
(*  Stage   : stage_beside, the hidden .upload-*.part copy.                  *)
(*  Link    : publish with os.link (Publish = "link").                       *)
(*  Reserve, Replace : publish where there are no hard links (Publish =      *)
(*            "rename"): open(name, "xb"), then os.replace moves the copy    *)
(*            onto the empty file.                                           *)
(*  Lost    : publish finds its copy gone: os.link raises, a reserved name   *)
(*            is removed (_reserve_and_replace), _post reopens the upload.   *)
(*  Commit  : the transaction that writes the File row.                      *)
(*  Discard : copy_and_import's finally, discard(temporary).                 *)
(*  Finish  : delete_chunked_upload: the row is gone.                        *)
(*  Kill    : the web process dies: its row stays COMPLETE, its files stay.  *)
(*  Expire  : delete_expired_uploads deletes a killed completion's row a     *)
(*            day later.                                                     *)
(*  Age     : LEFTOVER_AGE_SECONDS pass for files nobody works on anymore.   *)
(*  Sleep   : the computer sleeps for longer than that, so the files of a    *)
(*            running completion look old too.                               *)
(*  List, Remove : _sweep_folder. _leftovers lists the old .upload-*.part    *)
(*            files and the old empty files no File row holds; _completing   *)
(*            asks whether a user of the folder has a COMPLETE upload, and   *)
(*            the sweep skips the folder if one has; _remove looks at each   *)
(*            listed file again and removes it if it is still a leftover.    *)
(* part[c], name[c]: what completion c has at its .part path and at its      *)
(* library name ("empty": the reserved file of "rename").                    *)
(* Switches, TRUE being the code (FALSE for CheckFirst): Sweeps = FALSE      *)
(* removes nothing (the code before this sweep); CheckCompleting = FALSE     *)
(* goes by age alone; CheckFirst = TRUE asks for COMPLETE uploads before it  *)
(* lists the files; Recheck = FALSE removes what it listed without looking   *)
(* again.                                                                    *)
EXTENDS Naturals
CONSTANTS C, Publish, MaxKills, MaxSleeps, Sweeps, CheckCompleting,
          CheckFirst, Recheck
VARIABLES pc, row, part, name, held, partOld, nameOld, sp, listed,
          sweptLive, kills, sleeps
vars == <<pc, row, part, name, held, partOld, nameOld, sp, listed,
          sweptLive, kills, sleeps>>
fileVars == <<part, name, held, partOld, nameOld>>
sweepVars == <<sp, listed, sweptLive>>

Running == {"claimed", "staged", "reserved", "published", "committed",
            "discarded"}
Files == {"part", "name"} \X C

TypeOK ==
  /\ pc \in [C -> {"idle", "error", "done", "dead"} \cup Running]
  /\ row \in [C -> {"uploading", "complete", "gone"}]
  /\ part \in [C -> {"none", "present"}]
  /\ name \in [C -> {"none", "empty", "full"}]
  /\ held \in [C -> BOOLEAN]
  /\ partOld \in [C -> BOOLEAN] /\ nameOld \in [C -> BOOLEAN]
  /\ sp \in {"idle", "listed", "removing", "checked"} /\ listed \subseteq Files
  /\ sweptLive \in BOOLEAN
  /\ kills \in 0..MaxKills /\ sleeps \in 0..MaxSleeps

Init ==
  /\ pc = [c \in C |-> "idle"]
  /\ row = [c \in C |-> "uploading"]
  /\ part = [c \in C |-> "none"]
  /\ name = [c \in C |-> "none"]
  /\ held = [c \in C |-> FALSE]
  /\ partOld = [c \in C |-> FALSE] /\ nameOld = [c \in C |-> FALSE]
  /\ sp = "idle" /\ listed = {} /\ sweptLive = FALSE
  /\ kills = 0 /\ sleeps = 0

Go(c, s) == pc' = [pc EXCEPT ![c] = s]

Claim(c) ==
  /\ pc[c] = "idle" /\ Go(c, "claimed")
  /\ row' = [row EXCEPT ![c] = "complete"]
  /\ UNCHANGED <<fileVars, sweepVars, kills, sleeps>>

Stage(c) ==
  /\ pc[c] = "claimed" /\ Go(c, "staged")
  /\ part' = [part EXCEPT ![c] = "present"]
  /\ partOld' = [partOld EXCEPT ![c] = FALSE]
  /\ UNCHANGED <<row, name, held, nameOld, sweepVars, kills, sleeps>>

Link(c) ==
  /\ Publish = "link" /\ pc[c] = "staged" /\ part[c] = "present"
  /\ Go(c, "published")
  /\ name' = [name EXCEPT ![c] = "full"]
  /\ nameOld' = [nameOld EXCEPT ![c] = FALSE]
  /\ UNCHANGED <<row, part, held, partOld, sweepVars, kills, sleeps>>

Reserve(c) ==
  /\ Publish = "rename" /\ pc[c] = "staged" /\ part[c] = "present"
  /\ Go(c, "reserved")
  /\ name' = [name EXCEPT ![c] = "empty"]
  /\ nameOld' = [nameOld EXCEPT ![c] = FALSE]
  /\ UNCHANGED <<row, part, held, partOld, sweepVars, kills, sleeps>>

Replace(c) ==
  /\ pc[c] = "reserved" /\ part[c] = "present" /\ Go(c, "published")
  /\ name' = [name EXCEPT ![c] = "full"]
  /\ part' = [part EXCEPT ![c] = "none"]
  /\ nameOld' = [nameOld EXCEPT ![c] = FALSE]
  /\ UNCHANGED <<row, held, partOld, sweepVars, kills, sleeps>>

Lost(c) ==
  /\ pc[c] \in {"staged", "reserved"} /\ part[c] = "none"
  /\ Go(c, "error")
  /\ name' = [name EXCEPT ![c] = IF @ = "empty" THEN "none" ELSE @]
  /\ row' = [row EXCEPT ![c] = "uploading"]
  /\ UNCHANGED <<part, held, partOld, nameOld, sweepVars, kills, sleeps>>

Commit(c) ==
  /\ pc[c] = "published" /\ Go(c, "committed")
  /\ held' = [held EXCEPT ![c] = TRUE]
  /\ UNCHANGED <<row, part, name, partOld, nameOld, sweepVars, kills, sleeps>>

Discard(c) ==
  /\ pc[c] = "committed" /\ Go(c, "discarded")
  /\ part' = [part EXCEPT ![c] = "none"]
  /\ UNCHANGED <<row, name, held, partOld, nameOld, sweepVars, kills, sleeps>>

Finish(c) ==
  /\ pc[c] = "discarded" /\ Go(c, "done")
  /\ row' = [row EXCEPT ![c] = "gone"]
  /\ UNCHANGED <<fileVars, sweepVars, kills, sleeps>>

Kill(c) ==
  /\ pc[c] \in Running /\ kills < MaxKills
  /\ kills' = kills + 1 /\ Go(c, "dead")
  /\ UNCHANGED <<row, fileVars, sweepVars, sleeps>>

Expire(c) ==
  /\ pc[c] = "dead" /\ row[c] = "complete"
  /\ row' = [row EXCEPT ![c] = "gone"]
  /\ UNCHANGED <<pc, fileVars, sweepVars, kills, sleeps>>

AgedPart(c, all) == partOld[c] \/ (part[c] = "present" /\ (all \/ pc[c] \notin Running))
AgedName(c, all) == nameOld[c] \/ (name[c] # "none" /\ (all \/ pc[c] \notin Running))

Age ==
  /\ \E c \in C : AgedPart(c, FALSE) # partOld[c] \/ AgedName(c, FALSE) # nameOld[c]
  /\ partOld' = [c \in C |-> AgedPart(c, FALSE)]
  /\ nameOld' = [c \in C |-> AgedName(c, FALSE)]
  /\ UNCHANGED <<pc, row, part, name, held, sweepVars, kills, sleeps>>

Sleep ==
  /\ sleeps < MaxSleeps /\ sleeps' = sleeps + 1
  /\ partOld' = [c \in C |-> AgedPart(c, TRUE)]
  /\ nameOld' = [c \in C |-> AgedName(c, TRUE)]
  /\ UNCHANGED <<pc, row, part, name, held, sweepVars, kills>>

(* _is_leftover: an old .upload-*.part file, or an old empty file that no   *)
(* File row holds.                                                           *)
Leftover(f) ==
  IF f[1] = "part" THEN part[f[2]] = "present" /\ partOld[f[2]]
  ELSE name[f[2]] = "empty" /\ nameOld[f[2]] /\ ~held[f[2]]
Leftovers == {f \in Files : Leftover(f)}
Present(f) == IF f[1] = "part" THEN part[f[2]] # "none" ELSE name[f[2]] # "none"
Completing == CheckCompleting /\ \E c \in C : row[c] = "complete"

RemoveAll(S) ==
  /\ part' = [c \in C |-> IF <<"part", c>> \in S THEN "none" ELSE part[c]]
  /\ name' = [c \in C |-> IF <<"name", c>> \in S THEN "none" ELSE name[c]]
  /\ sweptLive' = (sweptLive \/ \E f \in S : Present(f) /\ pc[f[2]] \in Running)

List ==
  /\ Sweeps /\ ~CheckFirst /\ sp = "idle"
  /\ sp' = "listed" /\ listed' = Leftovers
  /\ UNCHANGED <<pc, row, fileVars, sweptLive, kills, sleeps>>

(* _completing, after the listing: a COMPLETE upload leaves the folder.    *)
Ask ==
  /\ sp = "listed"
  /\ IF Completing
       THEN sp' = "idle" /\ listed' = {}
       ELSE sp' = "removing" /\ UNCHANGED listed
  /\ UNCHANGED <<pc, row, fileVars, sweptLive, kills, sleeps>>

(* _remove, one listed file at a time: completions run on in between.      *)
Remove ==
  /\ sp = "removing" /\ listed # {}
  /\ \E f \in listed :
       /\ listed' = listed \ {f}
       /\ IF ~Recheck \/ Leftover(f)
            THEN RemoveAll({f})
            ELSE UNCHANGED <<part, name, sweptLive>>
  /\ UNCHANGED <<sp, pc, row, held, partOld, nameOld, kills, sleeps>>

Removed ==
  /\ sp = "removing" /\ listed = {} /\ sp' = "idle"
  /\ UNCHANGED <<pc, row, fileVars, listed, sweptLive, kills, sleeps>>

Check ==
  /\ Sweeps /\ CheckFirst /\ sp = "idle" /\ ~Completing
  /\ sp' = "checked"
  /\ UNCHANGED <<pc, row, fileVars, listed, sweptLive, kills, sleeps>>

ListRemove ==
  /\ sp = "checked" /\ sp' = "idle"
  /\ RemoveAll(Leftovers)
  /\ UNCHANGED <<pc, row, held, partOld, nameOld, listed, kills, sleeps>>

Step(c) == Claim(c) \/ Stage(c) \/ Link(c) \/ Reserve(c) \/ Replace(c)
           \/ Lost(c) \/ Commit(c) \/ Discard(c) \/ Finish(c)
SweepStep == List \/ Ask \/ Remove \/ Removed \/ Check \/ ListRemove
Next == \/ \E c \in C : Step(c) \/ Kill(c) \/ Expire(c)
        \/ Age \/ Sleep \/ SweepStep
Spec == /\ Init /\ [][Next]_vars
        /\ \A c \in C : WF_vars(Step(c)) /\ WF_vars(Expire(c))
        /\ WF_vars(Age) /\ WF_vars(SweepStep)

(* The sweep never removes a file of a completion that is still running,   *)
(* however long the computer slept.                                         *)
NoLiveSwept == ~sweptLive
(* The file a File row holds stays.                                         *)
PhotoFileKept == \A c \in C : held[c] => name[c] = "full"
(* Nothing a killed completion left stays for good.                         *)
LeftoversGo == <>[](\A c \in C : part[c] = "none" /\ name[c] # "empty")
=============================================================================
