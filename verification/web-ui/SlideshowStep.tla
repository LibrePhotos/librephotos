---------------------------- MODULE SlideshowStep ----------------------------
(***************************************************************************)
(* The viewer's slideshow (lightbox/useSlideshow.ts) over a list that loads *)
(* page by page: photos move on when their time is up, videos when they    *)
(* have ended, and it stops after the last item.                           *)
(*                                                                         *)
(* Tick        one unit of a photo's time passes while the slideshow runs. *)
(* Seen        the photo is on screen, or failed to load. WaitPhoto: its   *)
(*             time starts only then, or after MaxWait units without it.   *)
(* Play        the video starts to play, by itself or by the user. Again:  *)
(*             that ends what was known of it (ended, cannot play).        *)
(* Blocked     the browser does not let it start by itself, or it cannot   *)
(*             be played. Moves: it then gets the time of a photo.         *)
(* End         the video has ended. Remember: also kept while the          *)
(*             slideshow is off.                                           *)
(* Step        the item is done: on to the next one, or stop at the end.   *)
(*             WaitPage: the next item may be on a page that is loading,   *)
(*             which is not the end.                                       *)
(* Page        the next page of the list arrives.                          *)
(* Toggle, Hold, Arrow  the user: S, a zoom or an unsaved edit, the keys.  *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Last, Time, MaxWait, WaitPhoto, Again, Moves, Remember, WaitPage

VARIABLES kind, loaded, at, state, seen, waited, shownFor, video, active, held, bad

vars == <<kind, loaded, at, state, seen, waited, shownFor, video, active, held, bad>>
item == <<state, seen, waited, shownFor, video>>

Init ==
  /\ kind \in [1..Last -> {"photo", "video"}] /\ loaded \in 1..Last /\ at = 1
  /\ state = "showing" /\ seen = FALSE /\ waited = 0 /\ shownFor = 0 /\ video = "still"
  /\ active = TRUE /\ held = FALSE /\ bad = {}

Running == active /\ ~held
IsPhoto == kind[at] = "photo"
Timed == state # "done" /\ (IsPhoto \/ state = "unplayable")
Waits == WaitPhoto /\ IsPhoto /\ ~seen /\ waited < MaxWait

GoTo(i) ==
  /\ at' = i /\ state' = "showing" /\ seen' = FALSE /\ waited' = 0 /\ shownFor' = 0 /\ video' = "still"

Tick ==
  /\ Running /\ Timed
  /\ IF Waits
       THEN waited' = waited + 1 /\ UNCHANGED <<state, shownFor>>
       ELSE /\ shownFor' = shownFor + 1 /\ UNCHANGED waited
            /\ state' = IF shownFor + 1 = Time THEN "done" ELSE state
  /\ bad' = IF IsPhoto /\ ~Waits /\ ~seen /\ waited < MaxWait THEN bad \cup {"unseen"} ELSE bad
  /\ UNCHANGED <<kind, loaded, at, seen, video, active, held>>

Seen == IsPhoto /\ ~seen /\ seen' = TRUE /\ UNCHANGED <<kind, loaded, at, state, waited, shownFor, video, active, held, bad>>

Play ==
  /\ ~IsPhoto /\ (video = "still" \/ (video \in {"ended", "blocked"} /\ (~Running \/ state = "unplayable")))
  /\ video' = "playing"
  /\ state' = IF Again THEN "showing" ELSE state
  /\ UNCHANGED <<kind, loaded, at, seen, waited, shownFor, active, held, bad>>

Blocked ==
  /\ ~IsPhoto /\ video = "still" /\ video' = "blocked"
  /\ state' = IF Moves THEN "unplayable" ELSE state
  /\ UNCHANGED <<kind, loaded, at, seen, waited, shownFor, active, held, bad>>

End ==
  /\ video = "playing" /\ video' = "ended"
  /\ state' = IF Remember \/ active THEN "done" ELSE state
  /\ UNCHANGED <<kind, loaded, at, seen, waited, shownFor, active, held, bad>>

Step ==
  /\ Running /\ state = "done"
  /\ bad' = bad \cup (IF video = "playing" THEN {"cut"} ELSE {}) \cup (IF at < Last /\ at >= loaded THEN {"early"} ELSE {})
  /\ IF at < loaded
       THEN GoTo(at + 1) /\ UNCHANGED active
       ELSE active' = FALSE /\ UNCHANGED <<at, item>>
  /\ UNCHANGED <<kind, loaded, held>>

StepReady == WaitPage => (at < loaded \/ loaded = Last)

Page == loaded < Last /\ loaded' = loaded + 1 /\ UNCHANGED <<kind, at, item, active, held, bad>>

Toggle ==
  /\ active' = ~active /\ shownFor' = 0
  /\ UNCHANGED <<kind, loaded, at, state, seen, waited, video, held, bad>>

Hold == held' = ~held /\ UNCHANGED <<kind, loaded, at, item, active, bad>>

Arrow ==
  /\ \E i \in {at - 1, at + 1} : i \in 1..loaded /\ GoTo(i)
  /\ UNCHANGED <<kind, loaded, active, held, bad>>

Goes == StepReady /\ Step
Starts == video = "still" /\ (Play \/ Blocked)

Next == Tick \/ Seen \/ Play \/ Blocked \/ End \/ Goes \/ Page \/ Toggle \/ Hold \/ Arrow

Spec ==
  Init /\ [][Next]_vars
  /\ WF_vars(Tick) /\ WF_vars(Goes) /\ WF_vars(Page) /\ WF_vars(End) /\ WF_vars(Starts)

TypeOK ==
  /\ at \in 1..Last /\ loaded \in 1..Last /\ waited \in 0..MaxWait /\ shownFor \in 0..Time
  /\ state \in {"showing", "unplayable", "done"} /\ video \in {"still", "playing", "ended", "blocked"}

\* A photo's time does not run while it is still loading, up to the longest wait.
PhotosAreSeen == "unseen" \notin bad

\* The slideshow does not leave a video that is playing.
VideosPlayOut == "cut" \notin bad

\* It stops by itself only after the last item of the list.
StopsAtTheEnd == "early" \notin bad

\* A running slideshow leaves every item, or the user stops or holds it.
MovesOn == \A i \in 1..Last : (Running /\ at = i) ~> (at # i \/ ~Running)
=============================================================================
