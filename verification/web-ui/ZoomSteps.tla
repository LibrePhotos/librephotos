---- MODULE ZoomSteps ----
\* Promise (docs user-guide/viewing-photos.md "Zooming into the original"): the
\* zoom bar's minus and plus step from the zoom you see, and the step is the
\* zoom that stays, also while a wheel zoom is still to be committed.
\*
\* useLightboxGestures (apps/frontend/src/components/lightbox): a wheel zoom is
\* shown at once (show: `live`) and committed to React state 150 ms after the
\* last wheel event (`wheelTimer`, commit(live)). A button step (stepZoom)
\* computes the next stop and commits it; commit also sets `live`, and the
\* layout effect writes the committed view to `live` when React renders, which
\* happens before the next event. With FromLive the step starts from `live`,
\* otherwise from the committed state. Scales are the zoom stops 1..Stops.
EXTENDS Integers

CONSTANTS Stops, FromLive

VARIABLES live, state, timer, want

vars == <<live, state, timer, want>>

Scales == 1..Stops

Clamp(s) == IF s < 1 THEN 1 ELSE IF s > Stops THEN Stops ELSE s

TypeOK ==
  /\ live \in Scales
  /\ state \in Scales
  /\ timer \in {"idle", "pending"}
  /\ want \in Scales

Init ==
  /\ live = 1
  /\ state = 1
  /\ timer = "idle"
  /\ want = 1

\* onWheel: show the new scale, (re)start the commit timer.
Wheel(s) ==
  /\ live' = s
  /\ timer' = "pending"
  /\ want' = s
  /\ UNCHANGED state

\* The wheel timer fires: commit(live.current), rendered with its layout effect.
Commit ==
  /\ timer = "pending"
  /\ timer' = "idle"
  /\ state' = live
  /\ UNCHANGED <<live, want>>

\* stepZoom: the next stop from the base, committed and rendered.
Step(d) ==
  /\ LET base == IF FromLive THEN live ELSE state
         next == Clamp(base + d)
     IN /\ state' = next
        /\ live' = next
  /\ want' = Clamp(live + d)
  /\ UNCHANGED timer

Next == (\E s \in Scales : Wheel(s)) \/ Commit \/ Step(1) \/ Step(-1)

Spec == Init /\ [][Next]_vars /\ WF_vars(Commit)

\* Once nothing is left to commit, the zoom is the last one asked for.
LastAskStays == timer = "idle" => state = want /\ live = want

\* A wheel zoom is committed in the end.
Settles == (timer = "pending") ~> (timer = "idle")
====
