------------------------------ MODULE ScanResume ------------------------------
(***************************************************************************)
(* The camera-roll diff page by page, and what it lets the backup upload.  *)
(*                                                                         *)
(* Two albums: "lib" is the whole library (selected for backup) and "priv" *)
(* a user album that can be excluded. A pass (sync/device/media-sync.ts    *)
(* syncDeviceMedia) reads lib, then priv. Between any two pages, also of   *)
(* one job, a photo can be deleted, added (at the front, as an import with *)
(* an old date, or at the end), or moved into or out of priv. A job        *)
(* boundary or a kill changes nothing: the links, the marks (seen_round)   *)
(* and the cursor are stored after every page.                             *)
(*                                                                         *)
(*   Read       one page of readAlbum: link the photos, mark them seen,    *)
(*              store the cursor. CursorKind "offset" is Android (a row    *)
(*              position in the album as it is now), "id" is iOS (the last *)
(*              photo's id; rejected when that photo is gone, and then the *)
(*              round starts at the front again and skips what it marked). *)
(*   Settle     confirmMissing: a linked photo the round did not see. With *)
(*              Confirm the provider is asked (locate): still in the album *)
(*              keeps the link, gone unlinks it. Without, it is unlinked.  *)
(*   Enqueue    enqueueBackups, from the links.                            *)
(*   Take       processItem, first check; Start its second check and       *)
(*              beginSelectedUpload, right before the transfer.            *)
(*              DbCheck: the links and the selection allow the photo.      *)
(*              AskProvider: no excluded album holds the photo now         *)
(*              (createExcludedAlbumCheck); if one does, it is linked.     *)
(*              CheckAtStart: both are checked again at Start.             *)
(*              A photo that fails a check leaves the queue.               *)
(*                                                                         *)
(* Mutations: Confirm, DbCheck, AskProvider, CheckAtStart FALSE.           *)
(* CountRestart: a resumed read whose album has another size starts over   *)
(* (the code before). RejectFallback FALSE: a rejected cursor is retried.  *)
(* Churn: photo "o" comes and goes without end.                            *)
(* IntoPriv: photos can be added to priv or moved there, not only deleted. *)
(*                                                                         *)
(* Left out: hashing, the fast path (it links and marks like Read), and a  *)
(* photo moved into an excluded album between Start's answer from the      *)
(* provider and the first byte.                                            *)
(***************************************************************************)
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS PageSize, CursorKind, Confirm, DbCheck, AskProvider, CheckAtStart,
          CountRestart, RejectFallback, Churn, IntoPriv, MaxChanges, MaxToggles

Order == <<"o", "a", "b", "c", "n">>
Photos == {Order[i] : i \in 1..Len(Order)}
Late == {"o", "n"}

VARIABLES present, inPriv, libL, privL, seen, album, phase, cursor, mark, size,
          dirty, queue, libSel, excluded, changes, toggles, leaked, unselected

device == <<present, inPriv, changes>>
scan == <<libL, privL, seen, album, phase, cursor, mark, size, dirty>>
upload == <<queue, leaked, unselected>>
user == <<libSel, excluded, toggles>>
vars == <<device, scan, upload, user>>

None == "none"

TypeOK ==
  /\ present \subseteq Photos /\ inPriv \subseteq present
  /\ libL \subseteq Photos /\ privL \subseteq Photos /\ seen \subseteq Photos
  /\ album \in {"idle", "lib", "priv"}
  /\ phase \in {"read", "settle"}
  /\ cursor \in 0..Len(Order)
  /\ mark \in Photos \cup {None}
  /\ size \in 0..Len(Order)
  /\ dirty \in BOOLEAN
  /\ queue \in [Photos -> {"none", "pending", "checked", "done"}]
  /\ libSel \in BOOLEAN /\ excluded \in BOOLEAN
  /\ changes \in 0..MaxChanges /\ toggles \in 0..MaxToggles
  /\ leaked \in BOOLEAN /\ unselected \in BOOLEAN

Init ==
  /\ present = Photos \ Late /\ inPriv = {"b", "c"}
  /\ libL = Photos \ Late /\ privL = {"b", "c"}
  /\ seen = {} /\ album = "idle" /\ phase = "read"
  /\ cursor = 0 /\ mark = None /\ size = 0 /\ dirty = TRUE
  /\ queue = [p \in Photos |-> "none"]
  /\ libSel = TRUE /\ excluded = TRUE
  /\ changes = 0 /\ toggles = 0 /\ leaked = FALSE /\ unselected = FALSE

Members == IF album = "priv" THEN inPriv ELSE present
Listing == SelectSeq(Order, LAMBDA p : p \in Members)
Links == IF album = "priv" THEN privL ELSE libL

(***************************** the device ******************************)

Budgeted == changes < MaxChanges /\ changes' = changes + 1

Delete(p) ==
  /\ p \in present /\ Budgeted
  /\ present' = present \ {p} /\ inPriv' = inPriv \ {p}
  /\ dirty' = TRUE
  /\ UNCHANGED <<libL, privL, seen, album, phase, cursor, mark, size>>
  /\ UNCHANGED upload /\ UNCHANGED user

\* A new photo, in priv or only in the library.
Add(p, priv) ==
  /\ p \in Late \ present /\ Budgeted /\ (priv => IntoPriv)
  /\ present' = present \cup {p}
  /\ inPriv' = IF priv THEN inPriv \cup {p} ELSE inPriv
  /\ dirty' = TRUE
  /\ UNCHANGED <<libL, privL, seen, album, phase, cursor, mark, size>>
  /\ UNCHANGED upload /\ UNCHANGED user

MoveOut(p) ==
  /\ p \in inPriv /\ Budgeted
  /\ inPriv' = inPriv \ {p}
  /\ dirty' = TRUE
  /\ UNCHANGED present
  /\ UNCHANGED <<libL, privL, seen, album, phase, cursor, mark, size>>
  /\ UNCHANGED upload /\ UNCHANGED user

MoveIn(p) ==
  /\ IntoPriv /\ p \in present \ inPriv /\ Budgeted
  /\ inPriv' = inPriv \cup {p}
  /\ dirty' = TRUE
  /\ UNCHANGED present
  /\ UNCHANGED <<libL, privL, seen, album, phase, cursor, mark, size>>
  /\ UNCHANGED upload /\ UNCHANGED user

\* Unbounded: photo "o" keeps coming and going while a round runs.
Flicker ==
  /\ Churn /\ album # "idle"
  /\ present' = IF "o" \in present THEN present \ {"o"} ELSE present \cup {"o"}
  /\ UNCHANGED <<inPriv, changes>>
  /\ UNCHANGED scan /\ UNCHANGED upload /\ UNCHANGED user

(****************************** the scan *******************************)

StartPass ==
  /\ album = "idle" /\ dirty
  /\ dirty' = FALSE
  /\ album' = "lib" /\ phase' = "read" /\ seen' = {}
  /\ cursor' = 0 /\ mark' = None /\ size' = 0
  /\ UNCHANGED <<libL, privL>>
  /\ UNCHANGED device /\ UNCHANGED upload /\ UNCHANGED user

IndexOf(p) == IF \E i \in 1..Len(Listing) : Listing[i] = p
              THEN CHOOSE i \in 1..Len(Listing) : Listing[i] = p ELSE 0
Rejected == CursorKind = "id" /\ mark # None /\ mark \notin present
Moved == CountRestart /\ cursor > 0 /\ size # Len(Listing)
From == IF Moved \/ Rejected THEN 0
        ELSE IF CursorKind = "id" THEN (IF mark = None THEN 0 ELSE IndexOf(mark))
        ELSE cursor

Min(a, b) == IF a < b THEN a ELSE b

Read ==
  /\ album # "idle" /\ phase = "read"
  /\ RejectFallback \/ ~Rejected
  /\ LET to == Min(From + PageSize, Len(Listing))
         page == {Listing[i] : i \in (From + 1)..to}
         end == to = Len(Listing)
     IN /\ libL' = IF album = "lib" THEN libL \cup page ELSE libL
        /\ privL' = IF album = "priv" THEN privL \cup page ELSE privL
        /\ seen' = seen \cup page
        /\ phase' = IF end THEN "settle" ELSE "read"
        /\ cursor' = IF end THEN 0 ELSE to
        /\ mark' = IF end \/ to = 0 THEN None ELSE Listing[to]
        /\ size' = IF end THEN 0 ELSE Len(Listing)
  /\ UNCHANGED <<album, dirty>>
  /\ UNCHANGED device /\ UNCHANGED upload /\ UNCHANGED user

Missing == Links \ seen

Settle(p) ==
  /\ album # "idle" /\ phase = "settle" /\ p \in Missing
  /\ IF Confirm /\ p \in Members
     THEN seen' = seen \cup {p} /\ UNCHANGED <<libL, privL>>
     ELSE /\ UNCHANGED seen
          /\ libL' = IF album = "lib" THEN libL \ {p} ELSE libL
          /\ privL' = IF album = "priv" THEN privL \ {p} ELSE privL
  /\ UNCHANGED <<album, phase, cursor, mark, size, dirty>>
  /\ UNCHANGED device /\ UNCHANGED upload /\ UNCHANGED user

NextAlbum ==
  /\ album # "idle" /\ phase = "settle" /\ Missing = {}
  /\ album' = IF album = "lib" THEN "priv" ELSE "idle"
  /\ phase' = "read" /\ seen' = {}
  /\ UNCHANGED <<libL, privL, cursor, mark, size, dirty>>
  /\ UNCHANGED device /\ UNCHANGED upload /\ UNCHANGED user

(***************************** the backup ******************************)

Selected(p) == libSel /\ p \in libL /\ ~(excluded /\ p \in privL)
Excluded(p) == excluded /\ p \in inPriv

Toggle(what) ==
  /\ toggles < MaxToggles /\ toggles' = toggles + 1
  /\ libSel' = IF what = "lib" THEN ~libSel ELSE libSel
  /\ excluded' = IF what = "priv" THEN ~excluded ELSE excluded
  /\ UNCHANGED device /\ UNCHANGED scan /\ UNCHANGED upload

Enqueue(p) ==
  /\ queue[p] = "none" /\ Selected(p) /\ p \in present
  /\ queue' = [queue EXCEPT ![p] = "pending"]
  /\ UNCHANGED <<leaked, unselected>>
  /\ UNCHANGED device /\ UNCHANGED scan /\ UNCHANGED user

Refused(p) == (DbCheck /\ ~Selected(p)) \/ (AskProvider /\ Excluded(p))

\* A photo an excluded album holds is linked to it, so it is not queued again.
Relink(p) == privL' = IF AskProvider /\ Excluded(p) THEN privL \cup {p} ELSE privL

Take(p) ==
  /\ queue[p] = "pending"
  /\ queue' = [queue EXCEPT ![p] = IF Refused(p) \/ p \notin present THEN "none" ELSE "checked"]
  /\ Relink(p)
  /\ UNCHANGED <<leaked, unselected, libL, seen, album, phase, cursor, mark, size, dirty>>
  /\ UNCHANGED device /\ UNCHANGED user

Start(p) ==
  /\ queue[p] = "checked"
  /\ LET go == p \in present /\ ~(CheckAtStart /\ Refused(p))
     IN /\ queue' = [queue EXCEPT ![p] = IF go THEN "done" ELSE "none"]
        /\ leaked' = (leaked \/ (go /\ Excluded(p)))
        /\ unselected' = (unselected \/ (go /\ ~Selected(p)))
        /\ IF CheckAtStart THEN Relink(p) ELSE UNCHANGED privL
  /\ UNCHANGED <<libL, seen, album, phase, cursor, mark, size, dirty>>
  /\ UNCHANGED device /\ UNCHANGED user

ScanStep == StartPass \/ Read \/ NextAlbum \/ \E p \in Photos : Settle(p)

Next ==
  \/ ScanStep \/ Flicker
  \/ \E p \in Photos : Delete(p) \/ MoveOut(p) \/ MoveIn(p) \/ Enqueue(p) \/ Take(p) \/ Start(p)
  \/ \E p \in Late : Add(p, TRUE) \/ Add(p, FALSE)
  \/ Toggle("lib") \/ Toggle("priv")

Spec == Init /\ [][Next]_vars /\ WF_vars(ScanStep)
        /\ \A p \in Photos : WF_vars(Enqueue(p)) /\ WF_vars(Take(p)) /\ WF_vars(Start(p))

(***************************** promises ********************************)

\* An excluded photo is never uploaded.
NeverUploadsExcluded == ~leaked

\* Nothing the user no longer has selected is uploaded.
NeverUploadsUnselected == ~unselected

\* A link goes only when the photo has left the album.
UnlinksOnlyWhatLeft ==
  [][/\ \A p \in libL \ libL' : p \notin present
     /\ \A p \in privL \ privL' : p \notin inPriv]_vars

\* With no change left to look at, the links are the library.
IdleIsExact == (album = "idle" /\ ~dirty) => libL = present /\ privL = inPriv

\* Every round ends, whatever happens to the album meanwhile.
RoundEnds == (album # "idle") ~> (album = "idle")

\* What stays selected gets uploaded.
SelectedIsBackedUp ==
  \A p \in Photos : <>[](Selected(p) /\ p \in present /\ ~Excluded(p)) => <>(queue[p] = "done")
===============================================================================
