----------------------------- MODULE ViewerSteps -----------------------------
(***************************************************************************)
(* Which photo the viewer shows, when the keys, a swipe, the slideshow and *)
(* the close overlap, and the address that names the photo (?photo=) lags. *)
(*                                                                         *)
(* GoTo(p)    Lightbox.tsx goTo: the photo shows at once and a navigation  *)
(*            to its address starts (usePhotoListLightbox).                *)
(* Arrow(d)   the keys, the buttons, a slideshow step: to a neighbour.     *)
(* Swipe(d)   the finger lifts: the track slides for up to 0.3 s           *)
(*            (useLightboxGestures finishSwipe).                           *)
(* Settle     the slide is over and the viewer steps. Captured: to the     *)
(*            neighbour the swipe showed, also when a slideshow step came  *)
(*            in between; otherwise to the neighbour of the photo shown by *)
(*            then.                                                        *)
(* Close      the close button, Escape, Back: the address loses the photo  *)
(*            and the viewer unmounts. Cancelled: with it the swipe.       *)
(* Commit     the router reaches an address. LatestOnly: a navigation that *)
(*            a newer one replaced never does. The lightbox shows a photo  *)
(*            the address changed to, and the list opens the viewer for an *)
(*            address that names one.                                      *)
(* Open(p)    a tile is clicked.                                           *)
(***************************************************************************)
EXTENDS Integers, Sequences

CONSTANTS Last, MaxActs, Captured, Cancelled, LatestOnly

VARIABLES open, shown, addressed, navs, swipe, acts, bad

vars == <<open, shown, addressed, navs, swipe, acts, bad>>

NoSwipe == [from |-> 0, dir |-> 0]

Init ==
  /\ open = TRUE /\ shown = 2 /\ addressed = 2 /\ navs = <<>> /\ swipe = NoSwipe
  /\ acts = 0 /\ bad = {}

Act == acts < MaxActs /\ acts' = acts + 1

GoTo(p) == navs' = Append(navs, p) /\ shown' = IF open THEN p ELSE shown

Arrow(d) ==
  /\ Act /\ open /\ shown + d \in 1..Last
  /\ GoTo(shown + d)
  /\ UNCHANGED <<open, addressed, swipe, bad>>

Swipe(d) ==
  /\ Act /\ open /\ swipe = NoSwipe /\ shown + d \in 1..Last
  /\ swipe' = [from |-> shown, dir |-> d]
  /\ UNCHANGED <<open, shown, addressed, navs, bad>>

Settle ==
  /\ swipe # NoSwipe
  /\ LET base == IF Captured THEN swipe.from ELSE shown
         to == base + swipe.dir
     IN IF to \in 1..Last
          THEN /\ GoTo(to)
               /\ bad' = IF open /\ to # swipe.from + swipe.dir THEN bad \cup {"twice"} ELSE bad
          ELSE UNCHANGED <<navs, shown, bad>>
  /\ swipe' = NoSwipe
  /\ UNCHANGED <<open, addressed, acts>>

Close ==
  /\ Act /\ open /\ open' = FALSE /\ navs' = <<>>
  /\ swipe' = IF Cancelled THEN NoSwipe ELSE swipe
  /\ UNCHANGED <<shown, addressed, bad>>

Commit ==
  /\ navs # <<>>
  /\ LET p == IF LatestOnly THEN navs[Len(navs)] ELSE Head(navs)
     IN /\ navs' = IF LatestOnly THEN <<>> ELSE Tail(navs)
        /\ addressed' = p /\ open' = TRUE
        /\ shown' = IF p # addressed \/ ~open THEN p ELSE shown
        /\ bad' = bad \cup (IF open THEN {} ELSE {"reopened"})
                      \cup (IF open /\ p # addressed /\ p # shown THEN {"jumped"} ELSE {})
  /\ UNCHANGED <<swipe, acts>>

Open(p) ==
  /\ Act /\ ~open /\ navs = <<>> /\ swipe = NoSwipe
  /\ open' = TRUE /\ shown' = p /\ addressed' = p
  /\ UNCHANGED <<navs, swipe, bad>>

Next ==
  \/ \E d \in {-1, 1} : Arrow(d) \/ Swipe(d)
  \/ Settle \/ Close \/ Commit
  \/ \E p \in 1..Last : Open(p)

Spec == Init /\ [][Next]_vars /\ WF_vars(Commit) /\ WF_vars(Settle)

TypeOK == open \in BOOLEAN /\ shown \in 1..Last /\ addressed \in 1..Last /\ acts \in 0..MaxActs

\* A viewer that was closed opens again only when the user opens a photo.
StaysClosed == "reopened" \notin bad

\* A swipe goes to the photo it slid in, also when the slideshow moved on meanwhile.
OneSwipeOnePhoto == "twice" \notin bad

\* The address catching up never takes the viewer back to a photo it already left.
NeverJumpsBack == "jumped" \notin bad

\* In the end the address names the photo that is shown.
AddressCatchesUp == <>[](~open \/ addressed = shown)
=============================================================================
