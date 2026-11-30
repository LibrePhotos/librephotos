---- MODULE UploadFollowups ----
\* One user's upload follow-ups (api/jobs/upload_followups.py): requests from
\* finished import jobs, the debounced schedule, run_upload_followups tasks of
\* the at-least-once queue, the FollowupLease and the photos_added flag.
EXTENDS Naturals, FiniteSets

CONSTANTS Req, Tasks, MaxCrashes, SlowExpire, Heartbeat, TakeAtEnd, ClearIgnoresRequests,
          FreeIgnoresDirty

Active == {"pass", "steps", "release"}

VARIABLES reqPc, added, dirty, holder, live, scheduled, runPc, snap,
          covered, crashes

vars == <<reqPc, added, dirty, holder, live, scheduled, runPc, snap,
          covered, crashes>>

None == "none"

Init ==
  /\ reqPc = [q \in Req |-> "idle"]
  /\ added = {}
  /\ dirty = FALSE
  /\ holder = None
  /\ live = FALSE
  /\ scheduled = FALSE
  /\ runPc = [t \in Tasks |-> "unborn"]
  /\ snap = [t \in Tasks |-> {}]
  /\ covered = {}
  /\ crashes = 0

Held == holder # None /\ live

\* request_upload_followups: _states(user).update(photos_added=True)
ReqAdd(q) ==
  /\ reqPc[q] = "idle"
  /\ added' = added \cup {q}
  /\ reqPc' = [reqPc EXCEPT ![q] = "marked"]
  /\ UNCHANGED <<dirty, holder, live, scheduled, runPc, snap, covered, crashes>>

\* FollowupLease.mark_dirty, else schedule_upload_followups (schedule_once_by)
ReqMark(q) ==
  /\ reqPc[q] = "marked"
  /\ IF Held
       THEN /\ dirty' = TRUE
            /\ UNCHANGED scheduled
       ELSE /\ scheduled' = TRUE
            /\ UNCHANGED dirty
  /\ reqPc' = [reqPc EXCEPT ![q] = "done"]
  /\ UNCHANGED <<added, holder, live, runPc, snap, covered, crashes>>

\* scheduler.fire: the ONCE schedule is deleted and its task queued
Fire(t) ==
  /\ scheduled
  /\ runPc[t] = "unborn"
  /\ scheduled' = FALSE
  /\ runPc' = [runPc EXCEPT ![t] = "queued"]
  /\ UNCHANGED <<reqPc, added, dirty, holder, live, snap, covered, crashes>>

\* FollowupLease.acquire, else _look_again_when_the_lease_expires
Acquire(t) ==
  /\ runPc[t] = "queued"
  /\ IF ~Held
       THEN /\ holder' = t
            /\ live' = TRUE
            /\ dirty' = FALSE
            /\ runPc' = [runPc EXCEPT ![t] = "pass"]
            /\ UNCHANGED scheduled
       ELSE /\ scheduled' = TRUE
            /\ runPc' = [runPc EXCEPT ![t] = "done"]
            /\ UNCHANGED <<holder, live, dirty>>
  /\ UNCHANGED <<reqPc, added, snap, covered, crashes>>

\* _run_pass: before the fix, _take_photos_added cleared the flag before any work
\* (TakeAtEnd: _photos_added only reads the flag and photos_added_requests)
Take(t) ==
  /\ runPc[t] = "pass"
  /\ snap' = [snap EXCEPT ![t] = added]
  /\ added' = IF TakeAtEnd THEN added ELSE {}
  /\ runPc' = [runPc EXCEPT ![t] = "steps"]
  /\ UNCHANGED <<reqPc, dirty, holder, live, scheduled, covered, crashes>>

\* FOLLOWUP_STEPS (rebuild_similarity_index needs photos_added), then lease.renew();
\* TakeAtEnd: FollowupLease.clear_photos_added, conditional on the lease and on
\* photos_added_requests being what the pass read (no request came in meanwhile;
\* ClearIgnoresRequests: mutation, cleared whatever came in)
Steps(t) ==
  /\ runPc[t] = "steps"
  /\ covered' = covered \cup snap[t]
  /\ IF holder = t /\ live
       THEN /\ runPc' = [runPc EXCEPT ![t] = "release"]
            /\ added' = IF TakeAtEnd /\ (added = snap[t] \/ ClearIgnoresRequests)
                          THEN {} ELSE added
            /\ UNCHANGED scheduled
       ELSE /\ runPc' = [runPc EXCEPT ![t] = "done"]
            /\ scheduled' = TRUE
            /\ UNCHANGED added
  /\ UNCHANGED <<reqPc, dirty, holder, live, snap, crashes>>

\* FollowupLease.release: _free, else _go_again, else schedule now
Release(t) ==
  /\ runPc[t] = "release"
  \* FreeIgnoresDirty: mutation, _free without its dirty=False condition
  /\ CASE holder = t /\ live /\ (~dirty \/ FreeIgnoresDirty) ->
            /\ holder' = None /\ live' = FALSE
            /\ runPc' = [runPc EXCEPT ![t] = "done"]
            /\ UNCHANGED <<dirty, scheduled>>
       [] holder = t /\ live /\ dirty ->
            /\ dirty' = FALSE
            /\ runPc' = [runPc EXCEPT ![t] = "pass"]
            /\ UNCHANGED <<holder, live, scheduled>>
       [] OTHER ->
            /\ scheduled' = TRUE
            /\ runPc' = [runPc EXCEPT ![t] = "done"]
            /\ UNCHANGED <<holder, live, dirty>>
  /\ UNCHANGED <<reqPc, added, snap, covered, crashes>>

\* the worker dies mid-run: the task is queued again (store._lost); the
\* follow-up lease stays held until it expires
Crash(t) ==
  /\ runPc[t] \in Active
  /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ runPc' = [runPc EXCEPT ![t] = "queued"]
  /\ UNCHANGED <<reqPc, added, dirty, holder, live, scheduled, snap, covered>>

\* LEASE (15 min) passes without renew: the holder is dead, or (SlowExpire)
\* one step runs longer than the lease. With Heartbeat every step renews the
\* lease between sidecar requests (build_image_similarity_index after each page,
\* the embeddings after each batch, the faces after each face), whose timeouts
\* (api/runtime/http_timeouts.py) are far below LEASE, so a live run's lease
\* does not expire
Expire ==
  /\ Held
  /\ (SlowExpire /\ ~Heartbeat) \/ runPc[holder] \notin Active
  /\ live' = FALSE
  /\ dirty' = FALSE
  /\ UNCHANGED <<reqPc, added, holder, scheduled, runPc, snap, covered, crashes>>

Next ==
  \/ \E q \in Req : ReqAdd(q) \/ ReqMark(q)
  \/ \E t \in Tasks : Fire(t) \/ Acquire(t) \/ Take(t) \/ Steps(t) \/ Release(t) \/ Crash(t)
  \/ Expire

Spec == Init /\ [][Next]_vars

Quiescent ==
  /\ \A q \in Req : reqPc[q] = "done"
  /\ ~scheduled
  /\ \A t \in Tasks : runPc[t] \in {"unborn", "done"}

TypeOK ==
  /\ reqPc \in [Req -> {"idle", "marked", "done"}]
  /\ runPc \in [Tasks -> {"unborn", "queued", "pass", "steps", "release", "done"}]
  /\ added \subseteq Req /\ covered \subseteq Req

\* every request's photos went through a pass that saw photos_added
EveryRequestCovered == Quiescent => covered = Req

\* two runs never do the steps at once ("two workers never both hold it")
OneRunAtATime == \A t1, t2 \in Tasks :
  (runPc[t1] = "steps" /\ runPc[t2] = "steps") => t1 = t2
====
