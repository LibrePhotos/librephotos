------------------------------ MODULE FileDetails ------------------------------
(* The details the desktop library reads from its files (meta_state and the   *)
(* columns it writes), a drive that goes away while they are read, and the     *)
(* one reread of the videos an older app indexed without their details.       *)
(* The disk and the user:                                                       *)
(*  Unplug, Plug  the drive or the network share goes away and comes back      *)
(*  Change        another app writes the file                                  *)
(*  Notice        upsertWalkedFiles: the row gets the new size and time and is *)
(*                'pending' again                                              *)
(* The start (library/indexer.ts startLibrary):                                *)
(*  Request       requestVideoDetails: every 'done' or 'failed' video is       *)
(*                'pending', unless app_meta desktop_video_details is set      *)
(*  Mark          setMeta desktop_video_details (before Request with MarkFirst) *)
(*  Begin         with RetryAtStart, retryMetadata: every 'retry' is 'pending'; *)
(*                then wakeMetadata                                            *)
(*  Quit          the app ends or crashes anywhere; the database stays         *)
(* The pass (metadataPass in a worker()):                                      *)
(*  Claim         pendingMetadata: the pending rows with their versions; with  *)
(*                none the worker sleeps                                       *)
(*  ReadFile      image_info reads the file: its details, or unread when it    *)
(*                cannot be opened or read                                     *)
(*  ReadSide      find_sidecar and read_fields_of: the sidecar's details, or   *)
(*                unread on any error but a missing sidecar beside a file that *)
(*                is still there; with SideGone an unreadable sidecar counts   *)
(*                as no sidecar                                                *)
(*  Apply         applyFileMetadata while the row still has the claimed        *)
(*                version: details and 'done', or 'retry' for an unread file   *)
(*                (StoreUnread stores it as 'done' without details, as a file  *)
(*                that has none; RetryAtOnce leaves it 'pending'). Of a file   *)
(*                whose sidecar alone is unread the file's own details are     *)
(*                stored, what came from the sidecar stays, and it is 'retry'. *)
(*                An unread file starts the timer (retryUnreadLater), unless   *)
(*                Timer is FALSE                                               *)
(*  Fire          the timer, or the first walk that works after one that did   *)
(*                not (reachable): retryMetadata and wakeMetadata              *)
EXTENDS Naturals
CONSTANTS Files, MaxChanges, MaxPulls, MaxQuits,
          StoreUnread, RetryAtOnce, Timer, RetryAtStart, MarkFirst, SideGone

VARIABLES disk, row, rowVer, known, side, plugged, step, marked, claim, got, gotSide, awake, timer, tries, pulls, quits
vars == <<disk, row, rowVer, known, side, plugged, step, marked, claim, got, gotSide, awake, timer, tries, pulls, quits>>

Old == 0
Nothing == 90
Unread == 91
Free == 92
Waiting == 93
Vers == 1..(MaxChanges + 1)

TypeOK == /\ disk \in [Files -> Vers] /\ rowVer \in [Files -> Vers]
          /\ row \in [Files -> {"pending", "done", "failed", "retry"}]
          /\ known \in [Files -> Vers \cup {Old, Nothing}]
          /\ side \in [Files -> Vers \cup {Old, Nothing}]
          /\ plugged \in BOOLEAN /\ marked \in BOOLEAN /\ awake \in BOOLEAN /\ timer \in BOOLEAN
          /\ step \in {"request", "mark", "begin", "running"}
          /\ claim \in [Files -> Vers \cup {Free}]
          /\ got \in [Files -> Vers \cup {Free, Waiting, Unread}]
          /\ gotSide \in [Files -> Vers \cup {Free, Waiting, Unread}]
          /\ tries \in [Files -> 0..2] /\ pulls \in 0..MaxPulls /\ quits \in 0..MaxQuits

FirstStep == IF MarkFirst THEN "mark" ELSE "request"
SecondStep == IF MarkFirst THEN "request" ELSE "mark"
NoClaim == [f \in Files |-> Free]

Init == /\ disk = [f \in Files |-> 1] /\ rowVer = disk
        /\ row \in [Files -> {"pending", "done", "failed"}]
        /\ known = [f \in Files |-> IF row[f] = "done" THEN Old ELSE Nothing]
        /\ side = known
        /\ plugged \in BOOLEAN /\ marked = FALSE /\ step = FirstStep
        /\ claim = NoClaim /\ got = NoClaim /\ gotSide = NoClaim /\ awake = FALSE /\ timer = FALSE
        /\ tries = [f \in Files |-> 0] /\ pulls = 0 /\ quits = 0

Unplug == /\ plugged /\ pulls < MaxPulls /\ plugged' = FALSE /\ pulls' = pulls + 1
          /\ UNCHANGED <<disk, row, rowVer, known, side, step, marked, claim, got, gotSide, awake, timer, tries, quits>>
Plug == /\ ~plugged /\ plugged' = TRUE
        /\ UNCHANGED <<disk, row, rowVer, known, side, step, marked, claim, got, gotSide, awake, timer, tries, pulls, quits>>

Change(f) == /\ plugged /\ disk[f] <= MaxChanges /\ disk' = [disk EXCEPT ![f] = @ + 1]
             /\ UNCHANGED <<row, rowVer, known, side, plugged, step, marked, claim, got, gotSide, awake, timer, tries, pulls, quits>>
Notice(f) == /\ step = "running" /\ plugged /\ rowVer[f] # disk[f]
             /\ rowVer' = [rowVer EXCEPT ![f] = disk[f]] /\ row' = [row EXCEPT ![f] = "pending"]
             /\ awake' = TRUE /\ tries' = [tries EXCEPT ![f] = 0]
             /\ UNCHANGED <<disk, known, side, plugged, step, marked, claim, got, gotSide, timer, pulls, quits>>

Request == /\ step = "request"
           /\ row' = IF marked /\ ~MarkFirst THEN row
                     ELSE [f \in Files |-> IF row[f] \in {"done", "failed"} THEN "pending" ELSE row[f]]
           /\ step' = IF MarkFirst THEN "begin" ELSE "mark"
           /\ UNCHANGED <<disk, rowVer, known, side, plugged, marked, claim, got, gotSide, awake, timer, tries, pulls, quits>>
Mark == /\ step = "mark" /\ marked' = TRUE
        /\ step' = IF MarkFirst THEN (IF marked THEN "begin" ELSE "request") ELSE "begin"
        /\ UNCHANGED <<disk, row, rowVer, known, side, plugged, claim, got, gotSide, awake, timer, tries, pulls, quits>>
Again(r) == [f \in Files |-> IF r[f] = "retry" THEN "pending" ELSE r[f]]
Begin == /\ step = "begin" /\ step' = "running" /\ awake' = TRUE
         /\ row' = IF RetryAtStart THEN Again(row) ELSE row
         /\ tries' = [f \in Files |-> 0]
         /\ UNCHANGED <<disk, rowVer, known, side, plugged, marked, claim, got, gotSide, timer, pulls, quits>>
Quit == /\ quits < MaxQuits /\ quits' = quits + 1 /\ step' = FirstStep
        /\ claim' = NoClaim /\ got' = NoClaim /\ gotSide' = NoClaim /\ awake' = FALSE /\ timer' = FALSE
        /\ UNCHANGED <<disk, row, rowVer, known, side, plugged, marked, tries, pulls>>

Pending(f) == row[f] = "pending"
Claim == /\ step = "running" /\ awake /\ claim = NoClaim
         /\ IF \E f \in Files : Pending(f)
            THEN /\ claim' = [f \in Files |-> IF Pending(f) THEN rowVer[f] ELSE Free]
                 /\ got' = [f \in Files |-> IF Pending(f) THEN Waiting ELSE Free]
                 /\ gotSide' = got'
                 /\ UNCHANGED awake
            ELSE /\ awake' = FALSE /\ UNCHANGED <<claim, got, gotSide>>
         /\ UNCHANGED <<disk, row, rowVer, known, side, plugged, step, marked, timer, tries, pulls, quits>>
Seen(f) == IF plugged THEN disk[f] ELSE Unread
ReadFile(f) == /\ got[f] = Waiting /\ got' = [got EXCEPT ![f] = Seen(f)]
               /\ UNCHANGED <<disk, row, rowVer, known, side, plugged, step, marked, claim, gotSide, awake, timer, tries, pulls, quits>>
ReadSide(f) == /\ got[f] # Waiting /\ gotSide[f] = Waiting /\ gotSide' = [gotSide EXCEPT ![f] = Seen(f)]
               /\ UNCHANGED <<disk, row, rowVer, known, side, plugged, step, marked, claim, got, awake, timer, tries, pulls, quits>>

Counts(f) == claim[f] # Free /\ claim[f] = rowVer[f]
FileUnread(f) == got[f] = Unread /\ ~StoreUnread
SideUnread(f) == gotSide[f] = Unread /\ ~StoreUnread /\ ~SideGone
After(f) == IF ~Counts(f) THEN row[f]
            ELSE IF ~FileUnread(f) /\ ~SideUnread(f) THEN "done"
            ELSE IF RetryAtOnce THEN "pending" ELSE "retry"
Stored(read) == IF read # Unread THEN read ELSE Nothing
Apply == /\ claim # NoClaim /\ \A f \in Files : got[f] # Waiting /\ gotSide[f] # Waiting
         /\ row' = [f \in Files |-> After(f)]
         /\ known' = [f \in Files |-> IF ~Counts(f) \/ FileUnread(f) THEN known[f] ELSE Stored(got[f])]
         /\ side' = [f \in Files |-> IF ~Counts(f) \/ FileUnread(f) \/ SideUnread(f) THEN side[f]
                                     ELSE Stored(gotSide[f])]
         /\ timer' = (timer \/ (Timer /\ \E f \in Files : got[f] = Unread \/ gotSide[f] = Unread))
         /\ tries' = [f \in Files |-> IF Counts(f) /\ After(f) # "done" /\ tries[f] < 2 THEN tries[f] + 1 ELSE tries[f]]
         /\ claim' = NoClaim /\ got' = NoClaim /\ gotSide' = NoClaim
         /\ UNCHANGED <<disk, rowVer, plugged, step, marked, awake, pulls, quits>>
Fire == /\ timer /\ timer' = FALSE /\ row' = Again(row) /\ awake' = TRUE
        /\ tries' = [f \in Files |-> 0]
        /\ UNCHANGED <<disk, rowVer, known, side, plugged, step, marked, claim, got, gotSide, pulls, quits>>

Next == \/ Unplug \/ Plug \/ Request \/ Mark \/ Begin \/ Quit \/ Claim \/ Apply \/ Fire
        \/ \E f \in Files : Change(f) \/ Notice(f) \/ ReadFile(f) \/ ReadSide(f)

Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Plug) /\ WF_vars(Request) /\ WF_vars(Mark) /\ WF_vars(Begin)
        /\ WF_vars(Claim) /\ WF_vars(Apply) /\ WF_vars(Fire)
        /\ \A f \in Files : WF_vars(Notice(f)) /\ WF_vars(ReadFile(f)) /\ WF_vars(ReadSide(f))

WasRead(f) == known[f] \in Vers /\ known[f] >= rowVer[f] /\ side[f] \in Vers /\ side[f] >= rowVer[f]
DoneWasRead == \A f \in Files : (marked /\ step = "running" /\ row[f] = "done") => WasRead(f)
OneTry == \A f \in Files : tries[f] <= 1
NothingForgotten == [][\A f \in Files : (known[f] \in Vers => known'[f] \in Vers) /\ (side[f] \in Vers => side'[f] \in Vers)]_vars
AllRead == <>[](\A f \in Files : row[f] = "done" /\ known[f] = disk[f] /\ side[f] = disk[f])
================================================================================
