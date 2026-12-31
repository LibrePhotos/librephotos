# jobs

TLA+ models of the task queue, its retries, the scheduler, the throttle and the face-clustering gate.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at a1779aa48; ClusteringGate at a03479725 plus the fix of 1.8.0 (`fix/race-people-locks`). The order of the job list in `api/views/jobs.py` (jobs not yet started first, then newest started; `feat/mobile-account-library`) is a read that no model here depends on: cancel and remove act on one job by id, whatever page it was listed on.

## QueueLease

Promise: each member of a task group (`enqueue_group`) runs on at most one worker at a time, the group counts each member's end exactly once, the group follow-up fires only after every member ended, a capped queue never runs more than its cap, and every member ends. Workers claim, renew and end tasks; a worker can be hard-killed and the pool or the reaper requeues what it held.

| Action | Backend |
|---|---|
| `Claim` | `apps/backend/api/jobs/store.py` `claim` (with `_allowed` for the cap) |
| `ClaimRead`, `ClaimWrite` | mutation only: `claim` split into a read and an unconditional write |
| `Succeed` | `apps/backend/api/jobs/worker.py` `run_task` -> `store.succeed` (`_still_holds` locks the held row, then `_release_successors`, `_member_ended`, delete) |
| `Fail` | `run_task` -> `store.fail` -> `store._end_rows(_held(task), FAILED)` |
| `MemberEnded` | `store._member_ended` |
| `Lost` | `store._lost(task, reason, rows)`, `rows` = `_held(task)` (with `lease_until < now` from the reaper) |
| `Crash` | a hard kill of a worker process (OOM, deploy restart) |
| `PoolReplace` | `apps/backend/api/jobs/pool.py` `Pool.replace` -> `Pool._requeue` -> `store.requeue_worker` |
| `Expire` | ten minutes without a successful renew (`store.LEASE`) |
| `Renew` | `Worker._renew` -> `store.renew` (a `False` result marks the lease lost: `Worker._lose`, then `LeaseLostError` at the next `checkpoint()`, which the model leaves out) |
| `ReaperRead`, `ReaperLost` | `store.requeue_expired` (run by `Pool.tick` every 30 s): the read of expired rows, then `_lost` per row |

Constants: `Workers`, `Tasks`, `MaxAttempts`, `MaxCrashes`, `Cap`; switches `AtomicClaim` (FALSE is the mutation), `LeaseFromWrite` (the lease counts from the moment the claim holds its lock; FALSE is the code up to 1.7.0, which read the clock before it waited for the lock), `AllowStall` (a live worker misses renewing for a whole lease: host suspend, DB outage, SQLite write lock held over 10 min), `Fenced` (the code since #3170: every write after the claim matches the attempt, `store._held` = pk, `status=RUNNING`, `worker` and the claim's `started_at`, the holder `<<w, inc>>` here, and `_lost` from the reaper also `lease_until < now`; FALSE is the code before it), `SinglePool` (FALSE: several hosts, each with its pool and reaper).

| Config | Workers | Tasks | MaxAttempts | MaxCrashes | Cap | AtomicClaim | LeaseFromWrite | AllowStall | Fenced | SinglePool | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| QueueLease | 2 | 2 | 2 | 1 | 2 | TRUE | TRUE | FALSE | TRUE | TRUE | current code, crashes only | ok | |
| QueueLeaseBig | 3 | 2 | 2 | 2 | 2 | TRUE | TRUE | FALSE | TRUE | TRUE | current code, crashes only | ok | |
| QueueLeaseBroken | 2 | 2 | 2 | 1 | 2 | FALSE | TRUE | FALSE | TRUE | TRUE | mutation | NoDoubleExecution | |
| QueueLeaseStall | 2 | 2 | 2 | 1 | 2 | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok | #4, fixed in #3170 |
| QueueLeaseStaleClock | 2 | 2 | 2 | 1 | 2 | TRUE | FALSE | FALSE | TRUE | TRUE | mutation (code up to 1.7.0) | NoDoubleExecution | lease from a clock read before the lock |
| QueueLeaseUnfenced | 2 | 2 | 2 | 1 | 2 | TRUE | TRUE | TRUE | FALSE | TRUE | mutation (code before #3170) | EndedCountExact | |
| QueueLeaseStallCap | 2 | 2 | 2 | 1 | 1 | TRUE | TRUE | TRUE | TRUE | TRUE | current code, limit of the fence | CapRespected | #4 |
| QueueLeaseMultiPool | 2 | 2 | 2 | 1 | 2 | TRUE | TRUE | FALSE | TRUE | FALSE | current code | ok | multi-pool requeue, fixed in #3170 |
| QueueLeaseMultiPoolUnfenced | 2 | 2 | 2 | 1 | 2 | TRUE | TRUE | FALSE | FALSE | FALSE | mutation (code before #3170) | NoDoubleExecution | |
| QueueLeaseFenced | 2 | 2 | 2 | 1 | 2 | TRUE | TRUE | TRUE | TRUE | TRUE | current code (also checks `EveryTaskEnds`) | ok | |
| QueueLeaseFencedBig | 2 | 2 | 2 | 2 | 2 | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok | |
| QueueLeaseFencedDouble | 2 | 2 | 2 | 1 | 2 | TRUE | TRUE | TRUE | TRUE | TRUE | limit of the fix | NoDoubleExecution | #4 |

QueueLease last confirmed against the code at 4dd75e1a2 (#3291).

- #4: up to #3170 a worker that lost its lease still ended the row another worker held, so the group follow-up fired before a member ran. The fence fixes the counts; what stays (QueueLeaseStallCap, QueueLeaseFencedDouble) is that a stalled worker keeps running the body until it reaches a checkpoint or finishes, so a member can run twice and the heavy cap can be exceeded meanwhile.
- Multi-pool requeue: up to #3170, with several hosts, one reaper's `_lost` could requeue a task that another host's `Pool.replace` already requeued and a worker claimed again; `_lost` matched on pk and `status=RUNNING` only.
- Lease from a clock read before the lock (QueueLeaseStaleClock): `claim` and `renew` took `timezone.now()`, then waited for the lock (on SQLite the write lock, up to `SQLITE_TIMEOUT_SECONDS`, 300 s), then wrote `lease_until` from that old time. A wait longer than the lease gave the task a lease that had run out, and the next reaper handed it to a second worker while the first ran it. With the 10-minute lease this only cost up to five of the ten minutes; `test_every_task_runs_once_across_processes`, with a lease of 2 s up to then, ran tasks twice on a loaded machine. Both now read the clock once they hold the lock.
- QueueLeaseFencedDouble checks only `NoDoubleExecution` under the fix: fencing guards the writes, but a stalled worker still runs the task body while a second worker runs it again. Task bodies have to tolerate that.
- QueueLeaseFenced and QueueLeaseFencedBig leave `NoDoubleExecution` out for that reason.

## JobRetry

Promise: when the queue runs a job's head task (`scan_photos`, `cluster_all_faces`, ...) again after a kill or a lapsed lease, two attempts never work on the job at once, only the attempt that owns the job writes its outcome or progress, the queue never fails a job while its head still runs, the head row is gone only once the work ran or the job failed, the step chained after it (`queue.enqueue_chain`) starts only after that work, a job that completed reached its target, and the job ends without the stuck-job cleanup.

| Action | Backend |
|---|---|
| `ClaimTask` | `apps/backend/api/jobs/store.py` `claim` -> `_hand_job_to` (hands the unstarted job row to the head: `LongRunningJob.claimed_by_task`, `held`) |
| `ClaimJob` | `apps/backend/api/models/long_running_job.py` `LongRunningJob.claim` (UPDATE where `finished=False` and `started_at IS NULL`; None makes the task return) |
| `Work` | an inline head's work, then `LongRunningJob.complete` (refused once the job ended) |
| `Target` | `update_progress(current=0, target=N)` (refused once the job ended, as `set_result` is) |
| `QueueAll` | `store.add_pieces` (`queue.enqueue_pieces`: `scan_jobs._queue_scan_work`, `processing_jobs._queue_per_photo_tasks`, `date_rules_job.reapply_date_rules_job`, `library_write.write_library_metadata`) and `queue.enqueue_group` (`scan_faces`): one transaction queues every piece and lets go of the job (`leave_to_pieces`); `add_pieces` queues nothing once the job has ended |
| `Enqueue` | `Atomic = FALSE`: one step of the fan-out up to 1.7.0, each its own commit: the progress before the first item, then `enqueue_task` of the next item |
| `Return` | the fan-out head returns |
| `Piece` | `apps/backend/api/directory_watcher/utils.py` `update_scan_counter(job_id, item=...)`: counts once per `CountedJobItem`, finishes the job at its target; the piece's row is then deleted |
| `Raise` | the head raises (`MaxRaises`): `run_task` -> `store.fail`, which ends the head row and the chained step and, with `SettleRaise` (the code since 1.8.0), settles the job the head holds |
| `LetGo`, `Succeed` | `store.succeed`: first commit `_let_go_of_job` (`claimed_by_task = NULL`), then the fenced end of the head row (#3170) and `_job_went_through` |
| `Crash`, `Lost(TRUE, a)` | a hard kill, then `apps/backend/api/jobs/pool.py` `Pool.replace` (also after the memory watchdog's `EXIT_MEMORY`) or `Pool.shutdown` (also for a worker that exited during its grace) -> `store.requeue_worker` -> `store._lost(..., worker_gone=True)` -> `_settle_job` |
| `Stop`, `Lose` with `counts = FALSE` | LibrePhotos is closed: the attempt ends at a checkpoint (`Worker.run_one` -> `store.put_back`), or `Pool.shutdown` kills it after its grace (`store.put_back_of_worker`); the attempt is not counted |
| `Vanish`, `Expire` | the host goes away with the attempt (a Docker kill: `Pool.shutdown` never runs) and nobody renews the lease |
| `Abandon` | `apps/backend/api/jobs/worker.py` `Worker.run_one` catches a `DatabaseError` while recording the end and claims the next task; the head row stays running |
| `Stall`, `Renew` | a live attempt misses renewing its lease (laptop or VM suspend, a long database outage), and renews later (`Worker._renew`) |
| `OwnReaper` | `Pool.requeue_expired` -> `store.requeue_expired(Pool.still_runs)`: the holder is one of this pool's live processes and its `WorkerProcess` row (written by `Worker._renew`) still names the task, so the lease is renewed |
| `Reaper`, `Lost(FALSE, holder)` | `store.requeue_expired` for any other holder (gone, moved on, or another host's) -> `store._lost(..., worker_gone=False)` -> `_settle_job` |
| `FailStuck` | `apps/backend/api/jobs/cleanup.py` `fail_stuck_jobs` |

Constants: `MaxAttempts`, `MaxCrashes`, `MaxStops` (how often LibrePhotos is closed during an attempt), `StopCounts` (TRUE: a worker killed because LibrePhotos closes uses up an attempt, the code up to 1.7.0), `FanOut` (the head fans out to two pieces), `Atomic` (both pieces and the let-go are one commit, the code; FALSE is the code up to 1.7.0), `AllowStall` (one lapsed lease of a live head), `CrossPool` (the reaper that finds it is another host's), `Design` (`"fixed"` the code; `"old"` the code before #3171; `"reclaim"` the first version of #3171, which reopened the job row at every later claim of the head; `"traced"` the second, which left any job with a trace to its pieces and checked no liveness), and the mutations of `"fixed"`: `TraceCheck = FALSE` (only task rows count as a trace), `FailOnExpiry = FALSE` and `VouchByTask = FALSE` (the reaper renews whenever the holder's process is alive, as round 3 of #3171 did). The invariant `NoIdleVouch` says the reaper renews a lapsed lease only while its holder still runs the task.

The code (`_settle_job`, in `_lost`'s transaction) acts only on a job its head still holds, that is one whose head has not returned: when the worker is gone and the job left no trace (no other task with its `job_id`, no `CountedJobItem`), the row gets `started_at = NULL` and the retry takes it over; in every other case (a trace: the head was killed part way through its inline counting, or through a fan-out with `Atomic = FALSE`; a lease expired; the last attempt) the job is failed. A head that returned, or that queued all its pieces, has let go of its job, so its pieces finish it (`QueuedWorkGoesOn`).

| Config | Design | TraceCheck | FailOnExpiry | FanOut | AllowStall | CrossPool | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|
| JobRetry | fixed | TRUE | TRUE | FALSE | TRUE | FALSE | current code | ok | #6, fixed in #3171 |
| JobRetryFanOut | fixed | TRUE | TRUE | TRUE | TRUE | FALSE | current code | ok | |
| JobRetryCrossPool | fixed | TRUE | TRUE | TRUE | TRUE | TRUE | current code, limit | NoLiveHeadFailed | #6 |
| JobRetryCrossPoolSafety | fixed | TRUE | TRUE | TRUE | TRUE | TRUE | current code, without `NoLiveHeadFailed` | ok | |
| JobRetryNoReclaim | old | | | FALSE | FALSE | FALSE | mutation (code before #3171) | SucceededMeansWorked | |
| JobRetryReclaimFanOut | reclaim | | | TRUE | FALSE | FALSE | mutation (first version of #3171) | NoStuckJob | |
| JobRetryReclaimStall | reclaim | | | FALSE | TRUE | FALSE | mutation (first version of #3171) | NoTwoAttemptsWork | |
| JobRetryTraced | traced | | | TRUE | FALSE | FALSE | mutation (second version of #3171) | SucceededMeansWorked | |
| JobRetryNoTraceCheck | fixed | FALSE | TRUE | TRUE | FALSE | FALSE | mutation | NoStuckJob | |
| JobRetryNoExpiryFail | fixed | TRUE | FALSE | FALSE | TRUE | FALSE | mutation | SucceededMeansWorked | |
| JobRetryRaiseUnsettled | fixed (`SettleRaise = FALSE`) | TRUE | TRUE | FALSE | TRUE | FALSE | mutation (the code before 1.8.0), checks only `TypeOK` and `NoStuckJob` | NoStuckJob | 13 in `../platform` |
| JobRetryVouchByProcess | fixed (`VouchByTask = FALSE`) | TRUE | TRUE | TRUE | FALSE | FALSE | mutation (round 3 of #3171), checks only `TypeOK` and `ChainEnds` | liveness ChainEnds | |
| JobRetryQuit | fixed (`MaxStops = 4`) | TRUE | TRUE | FALSE | FALSE | FALSE | current code, closed again and again, no crash; also checks `QuitKeepsJob` | ok | |
| JobRetryQuitFanOut | fixed (`MaxStops = 4`) | TRUE | TRUE | TRUE | FALSE | FALSE | current code, closed again and again while the head queues its pieces; also checks `QuitKeepsJob` and `QueuedWorkGoesOn` | ok | |
| JobRetryQuitOneByOne | fixed (`MaxStops = 4`, `Atomic = FALSE`) | TRUE | TRUE | TRUE | FALSE | FALSE | mutation (the code up to 1.7.0) | QuitKeepsJob | |
| JobRetryQuitCounts | fixed (`MaxStops = 4`, `StopCounts = TRUE`) | TRUE | TRUE | FALSE | FALSE | FALSE | mutation (the code up to 1.7.0) | QuitKeepsJob | |

All run with `MaxAttempts = 3`, `MaxCrashes = 2` (kills and vanished hosts together), at most one lapsed lease and one abandoned head (JobRetry and JobRetryFanOut also one head that raises and one that LibrePhotos is closed on; the JobRetryQuit ones no kill), and check `JobEnds` and `ChainEnds` (the chained step is eventually queued or cancelled) besides the invariants.

JobRetry last confirmed against the head of `fix/race-job-retry-takeover` (#3171), including `Worker._register` clearing `task_id` and `Worker._renew` writing it under the running lock, which `NoIdleVouch` relies on. `Stop` was added with Quit LibrePhotos (1.8.0). `Atomic` came with it; the mutations of older designs and JobRetryNoTraceCheck keep `Atomic = FALSE`. Not modelled: a stalled head on another host whose job was failed still does its domain work and may queue pieces, which count nothing into the ended job; the cap on the reaper's renewals (`Pool.VOUCH_LIMIT`, three leases without the worker's own heartbeat moving) for a process that is alive but hung.

- #6: up to #3171, after a kill, the retried head task got None from `LongRunningJob.claim`, "succeeded" without working, the next chain step ran, and the job counted as running for 24 h. What stays (JobRetryCrossPool): with several hosts, another host's reaper cannot see that a head whose lease lapsed is alive, so it fails the job; a new start is then accepted while that head still works.

## Scheduler

Promise: each occurrence of an interval schedule fires at most once, although every host's pool runs the scheduler.

| Action | Backend |
|---|---|
| `ReadDue` | `apps/backend/api/jobs/scheduler.py` `run_due` (read of the due schedules, from `Pool.tick`) |
| `Fire` | `scheduler.fire`: UPDATE `next_run = following(...)` where pk and `next_run` = the value read, and `store.add(..., dedupe_key=schedule:pk)` in the same transaction |
| `TaskEnds` | the fired task ends, so the dedupe key is free again |
| `Tick` | time passes |

Constants: `Pools` (hosts), `Step` (interval), `MaxTime`; `CompareNextRun = FALSE` is the mutation (UPDATE where pk only).

| Config | Pools | Step | MaxTime | CompareNextRun | Kind | Expected |
|---|---|---|---|---|---|---|
| Scheduler | {a, b} | 2 | 6 | TRUE | current code | ok |
| SchedulerBroken | {a, b} | 2 | 6 | FALSE | mutation | OncePerOccurrence |

## Throttle

Promise: `throttle.take(key, seconds)` grants at most one caller per window of `seconds`, across processes.

| Action | Backend |
|---|---|
| `Update` | `apps/backend/api/jobs/throttle.py` `take`: UPDATE `Throttle` (`apps/backend/api/models/task_queue.py`) set `next_at` where key and `next_at <= now` |
| `Insert` | `take`: the INSERT when no row moved; an `IntegrityError` sends the caller back to wait |
| `ReadRow`, `WriteRow` | mutation only: read `next_at`, then write it |
| `Tick` | time passes |

Constants: `Procs`, `Seconds`, `MaxTime`; `AtomicUpdate = FALSE` is the mutation.

| Config | Procs | Seconds | MaxTime | AtomicUpdate | Kind | Expected |
|---|---|---|---|---|---|---|
| Throttle | {p1, p2, p3} | 2 | 4 | TRUE | current code | ok |
| ThrottleBroken | {p1, p2, p3} | 2 | 4 | FALSE | mutation | AtMostOnePerWindow |

## ClusteringGate

Promise: two rebuilds of one user's face clusters (`classify.create_all_clusters`, queued from the faces view, `enqueue_unique_followups` after Scan Faces, or `upload_followups.cluster_new_faces`) never interleave their delete and write, and the recorded watermark never claims faces the clusters do not cover. A separate temporal check asks that the watermark never moves backwards.

| Action | Backend |
|---|---|
| `AddFace` | a new face is stored |
| `Plan` | `apps/backend/api/faces/classify.py` `create_all_clusters`: watermark = `clustering_gate.latest_face_id`, HDBSCAN plan, outside any transaction |
| `Commit` | one transaction: `apps/backend/api/faces/clustering_gate.py` `lock_clustering`; with `SkipStale`, `clustering_gate.newer_clustering_recorded` ends a rebuild whose watermark is below the recorded one while a face between the two exists (a newer rebuild committed meanwhile; the model never deletes a face); otherwise `classify.delete_clustered_people`, `classify.delete_clusters`, `classify.write_clusters`, `clustering_gate.record_clustering(watermark)`, which keeps the greater of the two watermarks (`Greatest`) with `SkipStale` and writes the planned one without it |
| `Delete`, `Write` | mutation only: the delete and the write as separate steps without the lock |

Constants: `Rebuilds`, `MaxFaces`; `Locked = FALSE` is the mutation; `SkipStale` (the code since 1.8.0; FALSE is the code before it). `ClustersNeverOlder` asks that the faces the clusters cover never go back either.

| Config | Rebuilds | MaxFaces | Locked | SkipStale | Checks | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|
| ClusteringGate | {r1, r2} | 3 | TRUE | TRUE | invariants | current code | ok | |
| ClusteringGateBroken | {r1, r2} | 3 | FALSE | TRUE | invariants | mutation | NoInterleavedRebuild | |
| ClusteringGateWatermark | {r1, r2} | 3 | TRUE | TRUE | `WatermarkMonotone`, `ClustersNeverOlder` | current code | ok | |
| ClusteringGateWatermarkUnfenced | {r1, r2} | 3 | TRUE | FALSE | `WatermarkMonotone`, `ClustersNeverOlder` | mutation: the code before 1.8.0 | WatermarkMonotone | #22 |

- #22 (fixed in 1.8.0): two rebuilds could move the face-cluster watermark backwards, because `record_clustering` wrote the planned watermark unconditionally; the older rebuild committing last also replaced the newer clusters with its older ones. Since 1.8.0 it changes nothing (`apps/docs/docs/development/contribution/backend/people.md`).

## WorkerStart

Promise: neither a worker that ends while the pool starts it nor a database error while the pool counts the waiting tasks stops the job pool, and the slot gets a running worker again; a slot whose worker keeps ending is reported once; and the pool only ever stops with an error report. On Windows a worker is spawned: the child process is created, then the pool hands it the handles of its stop event, and a child that has ended by then (a virus scanner killing it, a failure at its own start) makes `DuplicateHandle` fail with WinError 5 inside `process.start()` (issue 74 of the error tracker). Up to 1.8.0 that error left `Pool.run` and stopped the whole job pool. Up to 1.9.0 a `DatabaseError` in the count did the same: after a database restart no worker ran until LibrePhotos was started again.

| Action | Backend |
|---|---|
| `StartOk` | `apps/backend/api/jobs/pool.py` `Pool.start_worker`: the worker starts |
| `StartEnds` | `Pool.start_worker` -> `_start_failed`: `process.start()` raised `PermissionError` with `duplicate_for_child` in its traceback (`ended_while_handed_handles`); the slot waits `2^n` s (at most 60) in `restart_at`, logged as a warning, the `START_FAILURES_REPORTED`-th failure in a row (5) as an error |
| `StartRefused` | any other `PermissionError` (Windows refusing to start the worker program, `CreateProcess` ACCESS_DENIED) leaves `Pool.run`, as up to 1.8.0. A `FileNotFoundError` (the worker link gone) leaves it too, for `standalone.run_manage` to start the workers from the binary. |
| `DemandFails` | `Pool.wanted` -> `store.demand` raised a `DatabaseError` while a worker was missing; `Pool.tick` logs it as a warning, closes the connections and asks again on the next tick (1 s) |
| `Due` | `Pool.tick`: the restart time has passed and `start_missing` may start the slot again |
| `Exit` | a worker that ran long exits and `Pool.replace` frees its slot and sets its `quick_exits` back to 0 |

Constants: `MaxEnds` (children that end at start), `MaxExits`, `MaxOutages` (counts that fail), `ReportAfter`, `Handled` (FALSE is the code up to 1.8.0), `DbHandled` (FALSE is the code up to 1.9.0), `Reports` (FALSE is the first version of the fix: warnings only), `Refused`. Invariants: `TypeOK`, `PoolKeepsRunning`, `KeptEndingIsReported`, `StopsOnlyReported`; property: `AWorkerRuns`.

| Config | Changed constants | Kind | Expected |
|---|---|---|---|
| WorkerStart | `MaxEnds` 3, `MaxExits` 2, `MaxOutages` 2, `ReportAfter` 2 | current code | ok |
| WorkerStartRefused | `Refused` TRUE, without `PoolKeepsRunning` and `AWorkerRuns` | current code | ok |
| WorkerStartUnhandled | `Handled` FALSE | mutation (the code up to 1.8.0) | PoolKeepsRunning |
| WorkerStartUnhandledLiveness | `Handled` FALSE, without `PoolKeepsRunning` | mutation (the code up to 1.8.0) | AWorkerRuns |
| WorkerStartSilent | `Reports` FALSE | mutation (the first version of the fix) | KeptEndingIsReported |
| WorkerStartDbUnhandled | `DbHandled` FALSE | mutation (the code up to 1.9.0) | PoolKeepsRunning |

Left out: the other slots (each slot starts on its own), a worker that crashes soon after a good start (it counts towards the same failures in a row in `Pool.replace`), and the width and demand that decide whether a slot is wanted (`Pool.wanted`, see `api/tests/jobs/test_parallel_workers.py`). Last confirmed against the code at the commit that added `DemandFails` (1.10.0).
