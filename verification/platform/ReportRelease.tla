---------------------------- MODULE ReportRelease ----------------------------
(***************************************************************************)
(* One error, the server that raises it and the maintainers' tracker,     *)
(* across updates of the server and a resolve of the tracker's issue.      *)
(*                                                                         *)
(* Builds are numbered in the order they were made; DevBuilds are dev     *)
(* images or source checkouts (release dev+<commit>), the rest releases.  *)
(* FixedFrom is the first build with the fix; with FixWorks FALSE the fix *)
(* did not help and every build still raises the error.                   *)
(*                                                                         *)
(* Error    the server raises the error: api/error_reports/store.py       *)
(*          save_event counts it on a report of the last day (no send) or *)
(*          makes a new report, which share_new_report sends.             *)
(* Expire   a day passes: no report is a repeat window any more.          *)
(* Update   the server moves to a newer build (facts.release changes).    *)
(* Deliver  the tracker ingests one sent event (src/db/store.ts saveOne): *)
(*          it records when it first saw the release, then decides        *)
(*          whether a resolved issue reopens.                             *)
(* Resolve  a maintainer resolves the issue: in the next release (after  *)
(*          the newest release seen, not inclusive) or in a release that  *)
(*          is not out yet (inclusive).                                    *)
(*                                                                         *)
(* PerReleaseRepeat: a repeat must come from the same release (the        *)
(* release filter in save_event). ReleaseAwareReopen: the tracker reopens *)
(* only on a release the resolve does not cover, or on a dev build it     *)
(* first saw after the resolve; else on any event.                        *)
(***************************************************************************)
EXTENDS Integers, FiniteSets

CONSTANTS Builds, DevBuilds, FixedFrom, FixWorks, MaxTick,
          PerReleaseRepeat, ReleaseAwareReopen

ReleaseBuilds == Builds \ DevBuilds
First == CHOOSE b \in Builds : \A c \in Builds : b <= c
Max(S) == IF S = {} THEN 0 ELSE CHOOSE m \in S : \A x \in S : x <= m
ShipsFix == CHOOSE r \in ReleaseBuilds :
              r >= FixedFrom /\ \A x \in ReleaseBuilds : x >= FixedFrom => r <= x

VARIABLES build, local, outbox, seen, tick, status, threshold, inclusive,
          resolvedAt, regression, reopenedBy

vars == <<build, local, outbox, seen, tick, status, threshold, inclusive,
          resolvedAt, regression, reopenedBy>>

Init ==
  /\ build = First /\ local = {} /\ outbox = {}
  /\ seen = [b \in Builds |-> 0] /\ tick = 1
  /\ status = "none" /\ threshold = 0 /\ inclusive = FALSE /\ resolvedAt = 0
  /\ regression = FALSE /\ reopenedBy = 0

Raises(b) == ~FixWorks \/ b < FixedFrom

\* Whether the resolve leaves build b out: a release newer than the one it
\* names, or a dev build the tracker had not seen when it was resolved.
AfterResolve(b, firstSeen) ==
  IF b \in DevBuilds
    THEN firstSeen[b] = 0 \/ firstSeen[b] > resolvedAt
    ELSE IF inclusive THEN b >= threshold ELSE b > threshold

Repeat(b) == IF PerReleaseRepeat THEN b \in local ELSE local # {}

Error ==
  /\ Raises(build)
  /\ IF Repeat(build)
       THEN UNCHANGED <<local, outbox>>
       ELSE /\ local' = local \cup {build}
            /\ outbox' = outbox \cup {build}
  /\ regression' = (regression \/ (status = "resolved" /\ AfterResolve(build, seen)))
  /\ UNCHANGED <<build, seen, tick, status, threshold, inclusive, resolvedAt, reopenedBy>>

Expire ==
  /\ local # {}
  /\ local' = {}
  /\ UNCHANGED <<build, outbox, seen, tick, status, threshold, inclusive,
                 resolvedAt, regression, reopenedBy>>

Update ==
  /\ \E b \in Builds : b > build /\ build' = b
  /\ UNCHANGED <<local, outbox, seen, tick, status, threshold, inclusive,
                 resolvedAt, regression, reopenedBy>>

Reopens(b, firstSeen) == ~ReleaseAwareReopen \/ AfterResolve(b, firstSeen)

Deliver ==
  \E b \in outbox :
    LET firstSeen == IF seen[b] = 0 THEN [seen EXCEPT ![b] = tick] ELSE seen
    IN /\ outbox' = outbox \ {b}
       /\ seen' = firstSeen
       /\ IF status = "resolved" /\ Reopens(b, firstSeen)
            THEN status' = "unresolved" /\ reopenedBy' = b
            ELSE /\ status' = IF status = "none" THEN "unresolved" ELSE status
                 /\ UNCHANGED reopenedBy
       /\ UNCHANGED <<build, local, tick, threshold, inclusive, resolvedAt, regression>>

NewestRelease == Max({b \in ReleaseBuilds : seen[b] # 0})

Resolve ==
  /\ status = "unresolved" /\ tick < MaxTick
  /\ status' = "resolved" /\ resolvedAt' = tick /\ tick' = tick + 1
  /\ \/ inclusive' = FALSE /\ threshold' = NewestRelease
     \/ \E x \in ReleaseBuilds :
          /\ x > NewestRelease
          /\ inclusive' = TRUE /\ threshold' = x
  /\ regression' = FALSE /\ reopenedBy' = 0
  /\ UNCHANGED <<build, local, outbox, seen>>

Next == Error \/ Expire \/ Update \/ Deliver \/ Resolve

Spec == Init /\ [][Next]_vars /\ WF_vars(Deliver)

TypeOK ==
  /\ build \in Builds /\ local \subseteq Builds /\ outbox \subseteq Builds
  /\ seen \in [Builds -> 0..MaxTick] /\ tick \in 1..MaxTick
  /\ status \in {"none", "unresolved", "resolved"}
  /\ threshold \in ReleaseBuilds \cup {0} /\ inclusive \in BOOLEAN
  /\ resolvedAt \in 0..MaxTick /\ regression \in BOOLEAN
  /\ reopenedBy \in Builds \cup {0}

\* A resolved issue reopens only on a build its resolve leaves out.
NoStaleReopen == reopenedBy # 0 => AfterResolve(reopenedBy, seen)

\* A fix that works, resolved in the release that ships it, is never
\* reopened by a release: only the releases before it still report.
FixedReleaseQuiet ==
  (FixWorks /\ inclusive /\ threshold = ShipsFix) => reopenedBy \notin ReleaseBuilds

\* A fix that did not help is noticed: the error from a build the resolve
\* leaves out reaches the tracker and reopens the issue.
FailedFixNoticed == regression ~> status = "unresolved"
=============================================================================
