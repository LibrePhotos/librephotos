----------------------------- MODULE ViewerSteps -----------------------------
(***************************************************************************)
(* Which photo the viewer shows, when the keys, a swipe, the slideshow and *)
(* the close overlap, and the address that names the photo (?photo=) lags. *)
(*                                                                         *)
(* GoTo(p)    Lightbox.tsx goTo: the photo shows at once. Coalesced: the   *)
(*            write of its address waits until the steps pause             *)
(*            (useStepAddress in usePhotoListLightbox, 300 ms), a newer    *)
(*            step replacing it; otherwise the navigation starts at once.  *)
(* Arrow(d)   the keys (a held one repeats), the buttons, a slideshow      *)
(*            step: to a neighbour.                                        *)
(* Swipe(d)   the finger lifts: the track slides for up to 0.3 s           *)
(*            (useLightboxGestures finishSwipe).                           *)
(* Settle     the slide is over and the viewer steps. Captured: to the     *)
(*            neighbour the swipe showed, also when a slideshow step came  *)
(*            in between; otherwise to the neighbour of the photo shown by *)
(*            then.                                                        *)
(* Pause      no step for the delay: the time Safari counts history writes *)
(*            in (100 per 10 s) moves on, a new burst of steps begins.     *)
(* Flush      the delay is over: the pending address write navigates. A    *)
(*            navigation writes history.replaceState at once (burst).      *)
(*            ClosedDropsStep: a closed viewer's write is dropped (the     *)
(*            close cancels it, and the write keeps an address without a  *)
(*            photo as it is).                                             *)
(* Close      the close button, Escape, Back: the address loses the photo  *)
(*            and the viewer unmounts. Cancelled: with it the swipe.       *)
(* Commit     the router reaches an address.                               *)
(*            LatestOnly: a navigation that a newer one replaced never     *)
(*            does. The lightbox shows a photo the address changed to, and *)
(*            the list opens the viewer for an address that names one.     *)
(*            IgnoresOwnEcho: while the viewer waits for the address of    *)
(*            the photo it stepped to (Lightbox.tsx requested), an address *)
(*            naming another photo is an older write of its own arriving   *)
(*            late, and the viewer stays.                                  *)
(* Open(p)    a tile is clicked.                                           *)
(***************************************************************************)
EXTENDS Integers, Sequences

CONSTANTS Last, MaxActs, Captured, Cancelled, LatestOnly, Coalesced, ClosedDropsStep,
          IgnoresOwnEcho

VARIABLES open, shown, addressed, navs, swipe, acts, bad, pending, quiet, burst, requested

vars == <<open, shown, addressed, navs, swipe, acts, bad, pending, quiet, burst, requested>>

NoSwipe == [from |-> 0, dir |-> 0]

Init ==
  /\ open = TRUE /\ shown = 2 /\ addressed = 2 /\ navs = <<>> /\ swipe = NoSwipe
  /\ acts = 0 /\ bad = {} /\ pending = 0 /\ quiet = TRUE /\ burst = 0 /\ requested = 0

Act == acts < MaxActs /\ acts' = acts + 1

GoTo(p) ==
  /\ shown' = IF open THEN p ELSE shown
  /\ requested' = IF open /\ IgnoresOwnEcho THEN p ELSE requested
  /\ quiet' = FALSE
  /\ IF Coalesced
       THEN pending' = p /\ UNCHANGED <<navs, burst>>
       ELSE navs' = Append(navs, p) /\ burst' = burst + 1 /\ UNCHANGED pending

Arrow(d) ==
  /\ Act /\ open /\ shown + d \in 1..Last
  /\ GoTo(shown + d)
  /\ UNCHANGED <<open, addressed, swipe, bad>>

Swipe(d) ==
  /\ Act /\ open /\ swipe = NoSwipe /\ shown + d \in 1..Last
  /\ swipe' = [from |-> shown, dir |-> d]
  /\ UNCHANGED <<open, shown, addressed, navs, bad, pending, quiet, burst, requested>>

Settle ==
  /\ swipe # NoSwipe
  /\ LET base == IF Captured THEN swipe.from ELSE shown
         to == base + swipe.dir
     IN IF to \in 1..Last
          THEN /\ GoTo(to)
               /\ bad' = IF open /\ to # swipe.from + swipe.dir THEN bad \cup {"twice"} ELSE bad
          ELSE UNCHANGED <<navs, shown, bad, pending, quiet, requested, burst>>
  /\ swipe' = NoSwipe
  /\ UNCHANGED <<open, addressed, acts>>

Pause ==
  /\ ~quiet /\ quiet' = TRUE /\ burst' = 0
  /\ UNCHANGED <<open, shown, addressed, navs, swipe, acts, bad, pending, requested>>

Flush ==
  /\ pending # 0 /\ quiet
  /\ IF open \/ ~ClosedDropsStep
       THEN navs' = Append(navs, pending) /\ burst' = burst + 1
       ELSE UNCHANGED <<navs, burst>>
  /\ pending' = 0
  /\ UNCHANGED <<open, shown, addressed, swipe, acts, bad, quiet, requested>>

Close ==
  /\ Act /\ open /\ open' = FALSE /\ navs' = <<>>
  /\ swipe' = IF Cancelled THEN NoSwipe ELSE swipe
  /\ pending' = IF ClosedDropsStep THEN 0 ELSE pending
  /\ requested' = 0
  /\ UNCHANGED <<shown, addressed, bad, quiet, burst>>

Commit ==
  /\ navs # <<>>
  /\ LET p == IF LatestOnly THEN navs[Len(navs)] ELSE Head(navs)
         echo == open /\ requested # 0 /\ p # requested
         moved == p # addressed /\ ~echo
         now == IF moved \/ ~open THEN p ELSE shown
     IN /\ navs' = IF LatestOnly THEN <<>> ELSE Tail(navs)
        /\ addressed' = p /\ open' = TRUE
        /\ shown' = now
        /\ requested' = IF ~open \/ (p # addressed /\ p = requested) THEN 0 ELSE requested
        /\ bad' = bad \cup (IF open THEN {} ELSE {"reopened"})
                      \cup (IF open /\ now # shown THEN {"jumped"} ELSE {})
  /\ UNCHANGED <<swipe, acts, pending, quiet, burst>>

Open(p) ==
  /\ Act /\ ~open /\ navs = <<>> /\ swipe = NoSwipe
  /\ open' = TRUE /\ shown' = p /\ addressed' = p /\ requested' = 0
  /\ UNCHANGED <<navs, swipe, bad, pending, quiet, burst>>

Next ==
  \/ \E d \in {-1, 1} : Arrow(d) \/ Swipe(d)
  \/ Settle \/ Pause \/ Flush \/ Close \/ Commit
  \/ \E p \in 1..Last : Open(p)

Spec == Init /\ [][Next]_vars /\ WF_vars(Commit) /\ WF_vars(Settle) /\ WF_vars(Pause) /\ WF_vars(Flush)

TypeOK ==
  /\ open \in BOOLEAN /\ shown \in 1..Last /\ addressed \in 1..Last /\ acts \in 0..MaxActs
  /\ pending \in 0..Last /\ quiet \in BOOLEAN /\ burst \in Nat /\ requested \in 0..Last

\* A viewer that was closed opens again only when the user opens a photo.
StaysClosed == "reopened" \notin bad

\* A swipe goes to the photo it slid in, also when the slideshow moved on meanwhile.
OneSwipeOnePhoto == "twice" \notin bad

\* The address catching up never takes the viewer back to a photo it already left.
NeverJumpsBack == "jumped" \notin bad

\* Steps without a pause between them, a held arrow key, write the address at most once.
OneWritePerBurst == burst <= 1

\* In the end the address names the photo that is shown.
AddressCatchesUp == <>[](~open \/ addressed = shown)
=============================================================================
