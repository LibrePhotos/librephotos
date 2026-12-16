---------------------------- MODULE LinuxInstall ----------------------------
(* apps/backend/linux/install.sh: check_folder, the download, put_in_place,  *)
(* clean_up. Ctrl+C or a logout (Signal) runs clean_up, a power cut (Cut)    *)
(* does not. The person runs the script again after either.                  *)
(* program, kept: what $folder and $folder-old hold.                         *)
(* PutsBack: clean_up moves $folder-old back when $folder is missing.        *)
(* KeepsWithoutProgram: $folder-old stays when there is no $folder.         *)
EXTENDS Naturals
CONSTANTS PutsBack, KeepsWithoutProgram, MaxRuns
VARIABLES pc, program, kept, checked, how, runs
vars == <<pc, program, kept, checked, how, runs>>
Holds == {"none", "older", "old", "new"}

TypeOK == /\ pc \in {"idle", "download", "check", "clear", "aside", "place", "done"}
          /\ program \in Holds /\ kept \in Holds /\ checked \in BOOLEAN
          /\ how \in {"none", "signal", "cut"} /\ runs \in 0..MaxRuns
Init == /\ pc = "idle" /\ program = "old" /\ kept = "older" /\ checked = FALSE
        /\ how = "none" /\ runs = 0

Run == /\ pc \in {"idle", "done"} /\ runs < MaxRuns /\ runs' = runs + 1
       /\ pc' = "download" /\ checked' = FALSE /\ how' = "none"
       /\ UNCHANGED <<program, kept>>
Download == /\ pc = "download" /\ pc' = "check" /\ UNCHANGED <<program, kept, checked, how, runs>>
CheckSum == /\ pc = "check" /\ checked' = TRUE /\ pc' = "clear"
            /\ UNCHANGED <<program, kept, how, runs>>
Clear == /\ pc = "clear" /\ pc' = "aside"
         /\ kept' = (IF program = "none" /\ KeepsWithoutProgram THEN kept ELSE "none")
         /\ UNCHANGED <<program, checked, how, runs>>
Aside == /\ pc = "aside" /\ pc' = "place"
         /\ IF program = "none" THEN UNCHANGED <<program, kept>>
            ELSE kept' = program /\ program' = "none"
         /\ UNCHANGED <<checked, how, runs>>
Place == /\ pc = "place" /\ program' = "new" /\ pc' = "done"
         /\ UNCHANGED <<kept, checked, how, runs>>

Busy == pc \in {"download", "check", "clear", "aside", "place"}
Signal == /\ Busy /\ pc' = "idle" /\ how' = "signal"
          /\ IF PutsBack /\ program = "none" /\ kept # "none"
             THEN program' = kept /\ kept' = "none"
             ELSE UNCHANGED <<program, kept>>
          /\ UNCHANGED <<checked, runs>>
Cut == /\ Busy /\ pc' = "idle" /\ how' = "cut" /\ UNCHANGED <<program, kept, checked, runs>>

Next == Run \/ Download \/ CheckSum \/ Clear \/ Aside \/ Place \/ Signal \/ Cut
Spec == Init /\ [][Next]_vars

AlwaysARelease == program # "none" \/ kept # "none"
SignalKeepsProgram == how = "signal" => program # "none"
DoneIsNew == pc = "done" => program = "new" /\ checked
=============================================================================
