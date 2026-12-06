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
(* Silent: photos the phone never says the album of, until Wake, which     *)
(* need not come. Settle keeps their links; while an album is excluded     *)
(* they are held: the row waits and no attempt is used up. HoldBurns: the  *)
(* code before counted each of them as a failed upload, and the row was    *)
(* given up after MaxTries.                                                *)
(*                                                                         *)
(* Vanishes: priv disappears from the phone (deleted on iOS, or its last   *)
(* photo moved out on Android) and may come back with the same id; the    *)
(* user's choice for it stays. A pass no longer reads it. With            *)
(* UnlinkVanished the end of a pass asks the phone whether it is gone     *)
(* (unlinkVanishedAlbums, albumGone) and drops its links; a lookup that   *)
(* fails (MaxLookupFails) keeps them until the next diff.                 *)
(*                                                                         *)
(* Left out: hashing, the fast path (it links and marks like Read), and a  *)
(* photo moved into an excluded album between Start's answer from the      *)
(* provider and the first byte.                                            *)
(***************************************************************************)
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS PageSize, CursorKind, Confirm, DbCheck, AskProvider, CheckAtStart,
          CountRestart, RejectFallback, Churn, IntoPriv, Silent, HoldBurns,
          MaxChanges, MaxToggles, Vanishes, UnlinkVanished, MaxLookupFails

Order == <<"o", "a", "b", "c", "n">>
Photos == {Order[i] : i \in 1..Len(Order)}
Late == {"o", "n"}
MaxTries == 2

VARIABLES present, inPriv, libL, privL, seen, album, phase, cursor, mark, size,
          dirty, queue, libSel, excluded, changes, toggles, leaked, unselected,
          silent, unanswered, tries, privGone, lookupFails

device == <<present, inPriv, changes, silent, privGone>>
scan == <<libL, privL, seen, album, phase, cursor, mark, size, dirty, unanswered, lookupFails>>
upload == <<queue, leaked, unselected, tries>>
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
  /\ queue \in [Photos -> {"none", "pending", "checked", "done", "failed"}]
  /\ silent \subseteq Silent /\ unanswered \subseteq Silent
  /\ tries \in [Photos -> 0..MaxTries]
  /\ libSel \in BOOLEAN /\ excluded \in BOOLEAN
  /\ changes \in 0..MaxChanges /\ toggles \in 0..MaxToggles
  /\ leaked \in BOOLEAN /\ unselected \in BOOLEAN
  /\ privGone \in BOOLEAN /\ lookupFails \in 0..MaxLookupFails

Init ==
  /\ present = Photos \ Late /\ inPriv = {"b", "c"}
  /\ libL = Photos \ Late /\ privL = {"b", "c"}
  /\ seen = {} /\ album = "idle" /\ phase = "read"
  /\ cursor = 0 /\ mark = None /\ size = 0 /\ dirty = TRUE
  /\ queue = [p \in Photos |-> "none"]
  /\ libSel = TRUE /\ excluded = TRUE
  /\ changes = 0 /\ toggles = 0 /\ leaked = FALSE /\ unselected = FALSE
  /\ silent = Silent /\ unanswered = {} /\ tries = [p \in Photos |-> 0]
  /\ privGone = FALSE /\ lookupFails = 0

Members == IF album = "priv" THEN inPriv ELSE present
Listing == SelectSeq(Order, LAMBDA p : p \in Members)
Links == IF album = "priv" THEN privL ELSE libL

(***************************** the device ******************************)

Budgeted == changes < MaxChanges /\ changes' = changes + 1

Delete(p) ==
  /\ p \in present /\ Budgeted
  /\ present' = present \ {p} /\ inPriv' = inPriv \ {p}
  /\ dirty' = TRUE
  /\ UNCHANGED <<silent, privGone, libL, privL, seen, album, phase, cursor, mark, size, unanswered, lookupFails>>
  /\ UNCHANGED upload /\ UNCHANGED user

\* A new photo, in priv or only in the library.
Add(p, priv) ==
  /\ p \in Late \ present /\ Budgeted /\ (priv => IntoPriv /\ ~privGone)
  /\ present' = present \cup {p}
  /\ inPriv' = IF priv THEN inPriv \cup {p} ELSE inPriv
  /\ dirty' = TRUE
  /\ UNCHANGED <<silent, privGone, libL, privL, seen, album, phase, cursor, mark, size, unanswered, lookupFails>>
  /\ UNCHANGED upload /\ UNCHANGED user

MoveOut(p) ==
  /\ p \in inPriv /\ Budgeted
  /\ inPriv' = inPriv \ {p}
  /\ dirty' = TRUE
  /\ UNCHANGED present
  /\ UNCHANGED <<silent, privGone, libL, privL, seen, album, phase, cursor, mark, size, unanswered, lookupFails>>
  /\ UNCHANGED upload /\ UNCHANGED user

MoveIn(p) ==
  /\ IntoPriv /\ ~privGone /\ p \in present \ inPriv /\ Budgeted
  /\ inPriv' = inPriv \cup {p}
  /\ dirty' = TRUE
  /\ UNCHANGED present
  /\ UNCHANGED <<silent, privGone, libL, privL, seen, album, phase, cursor, mark, size, unanswered, lookupFails>>
  /\ UNCHANGED upload /\ UNCHANGED user

\* Unbounded: photo "o" keeps coming and going while a round runs.
Flicker ==
  /\ Churn /\ album # "idle"
  /\ present' = IF "o" \in present THEN present \ {"o"} ELSE present \cup {"o"}
  /\ UNCHANGED <<inPriv, changes, silent, privGone>>
  /\ UNCHANGED scan /\ UNCHANGED upload /\ UNCHANGED user

\* The phone answers for every photo from now on.
Wake ==
  /\ silent # {} /\ silent' = {}
  /\ UNCHANGED <<present, inPriv, changes, privGone>>
  /\ UNCHANGED scan /\ UNCHANGED upload /\ UNCHANGED user

\* priv is gone from the phone; its photos stay in the library.
Vanish ==
  /\ Vanishes /\ ~privGone /\ Budgeted
  /\ privGone' = TRUE /\ inPriv' = {} /\ dirty' = TRUE
  /\ UNCHANGED <<present, silent, libL, privL, seen, album, phase, cursor, mark, size, unanswered, lookupFails>>
  /\ UNCHANGED upload /\ UNCHANGED user

\* An album with the same id comes back, holding a photo again.
Return ==
  /\ privGone /\ Budgeted
  /\ privGone' = FALSE /\ inPriv' = {"b"} \cap present /\ dirty' = TRUE
  /\ UNCHANGED <<present, silent, libL, privL, seen, album, phase, cursor, mark, size, unanswered, lookupFails>>
  /\ UNCHANGED upload /\ UNCHANGED user

(****************************** the scan *******************************)

StartPass ==
  /\ album = "idle" /\ dirty
  /\ dirty' = FALSE
  /\ album' = "lib" /\ phase' = "read" /\ seen' = {}
  /\ cursor' = 0 /\ mark' = None /\ size' = 0 /\ unanswered' = {}
  /\ UNCHANGED <<libL, privL, lookupFails>>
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
  /\ UNCHANGED <<album, dirty, unanswered, lookupFails>>
  /\ UNCHANGED device /\ UNCHANGED upload /\ UNCHANGED user

Missing == Links \ seen

Settle(p) ==
  /\ album # "idle" /\ phase = "settle" /\ p \in Missing
  /\ unanswered' = IF Confirm /\ p \in silent THEN unanswered \cup {p} ELSE unanswered
  /\ IF Confirm /\ (p \in silent \/ p \in Members)
     THEN seen' = seen \cup {p} /\ UNCHANGED <<libL, privL>>
     ELSE /\ UNCHANGED seen
          /\ libL' = IF album = "lib" THEN libL \ {p} ELSE libL
          /\ privL' = IF album = "priv" THEN privL \ {p} ELSE privL
  /\ UNCHANGED <<album, phase, cursor, mark, size, dirty, lookupFails>>
  /\ UNCHANGED device /\ UNCHANGED upload /\ UNCHANGED user

\* The last album of the pass is read: a vanished priv is not in the list.
LastAlbum == album = "priv" \/ (album = "lib" /\ privGone)
Stale == privGone /\ privL # {}

NextAlbum ==
  /\ album # "idle" /\ phase = "settle" /\ Missing = {}
  /\ album' = IF LastAlbum THEN "idle" ELSE "priv"
  /\ phase' = "read" /\ seen' = {}
  /\ privL' = IF LastAlbum /\ UnlinkVanished /\ Stale THEN {} ELSE privL
  /\ UNCHANGED <<libL, cursor, mark, size, dirty, unanswered, lookupFails>>
  /\ UNCHANGED device /\ UNCHANGED upload /\ UNCHANGED user

\* albumGone throws: the links stay and the next diff asks again.
LookupFails ==
  /\ album # "idle" /\ phase = "settle" /\ Missing = {} /\ LastAlbum
  /\ UnlinkVanished /\ Stale /\ lookupFails < MaxLookupFails
  /\ lookupFails' = lookupFails + 1 /\ dirty' = TRUE
  /\ album' = "idle" /\ phase' = "read" /\ seen' = {}
  /\ UNCHANGED <<libL, privL, cursor, mark, size, unanswered>>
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
  /\ UNCHANGED <<leaked, unselected, tries>>
  /\ UNCHANGED device /\ UNCHANGED scan /\ UNCHANGED user

Refused(p) == (DbCheck /\ ~Selected(p)) \/ (AskProvider /\ Excluded(p))

\* The links allow the photo, an album is excluded, and the phone does not
\* say which album the photo is in.
Held(p) == /\ ~(DbCheck /\ ~Selected(p))
           /\ AskProvider /\ excluded /\ p \in silent

Hold(p) ==
  /\ tries' = IF HoldBurns THEN [tries EXCEPT ![p] = @ + 1] ELSE tries
  /\ queue' = [queue EXCEPT ![p] = IF HoldBurns /\ tries[p] + 1 = MaxTries THEN "failed" ELSE "pending"]
  /\ UNCHANGED <<leaked, unselected, privL>>

\* A photo an excluded album holds is linked to it, so it is not queued again.
Relink(p) == privL' = IF AskProvider /\ Excluded(p) /\ p \notin silent THEN privL \cup {p} ELSE privL

Take(p) ==
  /\ queue[p] = "pending"
  /\ IF Held(p) THEN Hold(p)
     ELSE /\ queue' = [queue EXCEPT ![p] = IF Refused(p) \/ p \notin present THEN "none" ELSE "checked"]
          /\ Relink(p)
          /\ UNCHANGED <<leaked, unselected, tries>>
  /\ UNCHANGED <<libL, seen, album, phase, cursor, mark, size, dirty, unanswered, lookupFails>>
  /\ UNCHANGED device /\ UNCHANGED user

Start(p) ==
  /\ queue[p] = "checked"
  /\ IF CheckAtStart /\ Held(p) THEN Hold(p) ELSE
     LET go == p \in present /\ ~(CheckAtStart /\ Refused(p))
     IN /\ queue' = [queue EXCEPT ![p] = IF go THEN "done" ELSE "none"]
        /\ leaked' = (leaked \/ (go /\ Excluded(p)))
        /\ unselected' = (unselected \/ (go /\ ~Selected(p)))
        /\ IF CheckAtStart THEN Relink(p) ELSE UNCHANGED privL
        /\ UNCHANGED tries
  /\ UNCHANGED <<libL, seen, album, phase, cursor, mark, size, dirty, unanswered, lookupFails>>
  /\ UNCHANGED device /\ UNCHANGED user

ScanStep == StartPass \/ Read \/ NextAlbum \/ \E p \in Photos : Settle(p)

Next ==
  \/ ScanStep \/ LookupFails \/ Flicker \/ Wake \/ Vanish \/ Return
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

\* With no change left to look at, the links are the library, but for
\* photos the phone did not answer for: they keep the links they had.
IdleIsExact == (album = "idle" /\ ~dirty) =>
  /\ present \subseteq libL /\ libL \ present \subseteq unanswered
  /\ inPriv \subseteq privL /\ privL \ inPriv \subseteq unanswered

\* Every round ends, whatever happens to the album meanwhile.
RoundEnds == (album # "idle") ~> (album = "idle")

\* What stays selected gets uploaded, also while the phone never answers for
\* another photo. One it never answers for waits while an album is excluded
\* and is uploaded once it answers or nothing is excluded any more.
SelectedIsBackedUp ==
  \A p \in Photos : <>[](Selected(p) /\ p \in present /\ ~Excluded(p) /\ ~(excluded /\ p \in silent)) => <>(queue[p] = "done")

\* A photo the phone has in no excluded album now is backed up, also when
\* the excluded album it was in is gone.
FollowsAlbumsNow ==
  \A p \in Photos : <>[](libSel /\ p \in present /\ ~Excluded(p) /\ p \notin silent) => <>(queue[p] = "done")

\* The same for one photo the phone may not answer for.
HeldIsBackedUp ==
  <>[](Selected("a") /\ "a" \in present /\ "a" \notin silent) => <>(queue["a"] = "done")
===============================================================================
