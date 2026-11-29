# jobs

TLA+ models of the task queue, its retries, the scheduler, the throttle and the face-clustering gate.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at a1779aa48.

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

Constants: `Workers`, `Tasks`, `MaxAttempts`, `MaxCrashes`, `Cap`; switches `AtomicClaim` (FALSE is the mutation), `AllowStall` (a live worker misses renewing for a whole lease: host suspend, DB outage, SQLite write lock held over 10 min), `Fenced` (the code since #3170: every write after the claim matches the attempt, `store._held` = pk, `status=RUNNING`, `worker` and the claim's `started_at`, the holder `<<w, inc>>` here, and `_lost` from the reaper also `lease_until < now`; FALSE is the code before it), `SinglePool` (FALSE: several hosts, each with its pool and reaper).

| Config | Workers | Tasks | MaxAttempts | MaxCrashes | Cap | AtomicClaim | AllowStall | Fenced | SinglePool | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| QueueLease | 2 | 2 | 2 | 1 | 2 | TRUE | FALSE | TRUE | TRUE | current code, crashes only | ok | |
| QueueLeaseBig | 3 | 2 | 2 | 2 | 2 | TRUE | FALSE | TRUE | TRUE | current code, crashes only | ok | |
| QueueLeaseBroken | 2 | 2 | 2 | 1 | 2 | FALSE | FALSE | TRUE | TRUE | mutation | NoDoubleExecution | |
| QueueLeaseStall | 2 | 2 | 2 | 1 | 2 | TRUE | TRUE | TRUE | TRUE | current code | ok | #4, fixed in #3170 |
| QueueLeaseUnfenced | 2 | 2 | 2 | 1 | 2 | TRUE | TRUE | FALSE | TRUE | mutation (code before #3170) | EndedCountExact | |
| QueueLeaseStallCap | 2 | 2 | 2 | 1 | 1 | TRUE | TRUE | TRUE | TRUE | current code, limit of the fence | CapRespected | #4 |
| QueueLeaseMultiPool | 2 | 2 | 2 | 1 | 2 | TRUE | FALSE | TRUE | FALSE | current code | ok | multi-pool requeue, fixed in #3170 |
| QueueLeaseMultiPoolUnfenced | 2 | 2 | 2 | 1 | 2 | TRUE | FALSE | FALSE | FALSE | mutation (code before #3170) | NoDoubleExecution | |
| QueueLeaseFenced | 2 | 2 | 2 | 1 | 2 | TRUE | TRUE | TRUE | TRUE | current code (also checks `EveryTaskEnds`) | ok | |
| QueueLeaseFencedBig | 2 | 2 | 2 | 2 | 2 | TRUE | TRUE | TRUE | TRUE | current code | ok | |
| QueueLeaseFencedDouble | 2 | 2 | 2 | 1 | 2 | TRUE | TRUE | TRUE | TRUE | limit of the fix | NoDoubleExecution | #4 |

QueueLease last confirmed against `fix/race-queue-lease` (#3170) on 002f132c5.

- #4: up to #3170 a worker that lost its lease still ended the row another worker held, so the group follow-up fired before a member ran. The fence fixes the counts; what stays (QueueLeaseStallCap, QueueLeaseFencedDouble) is that a stalled worker keeps running the body until it reaches a checkpoint or finishes, so a member can run twice and the heavy cap can be exceeded meanwhile.
- Multi-pool requeue: up to #3170, with several hosts, one reaper's `_lost` could requeue a task that another host's `Pool.replace` already requeued and a worker claimed again; `_lost` matched on pk and `status=RUNNING` only.
- QueueLeaseFencedDouble checks only `NoDoubleExecution` under the fix: fencing guards the writes, but a stalled worker still runs the task body while a second worker runs it again. Task bodies have to tolerate that.
- QueueLeaseFenced and QueueLeaseFencedBig leave `NoDoubleExecution` out for that reason.

## JobRetry

Promise: when the queue runs a job's head task (`scan_photos`, `cluster_all_faces`, ...) again after a kill or a stall, two attempts never work on the job at once, only the attempt that owns the job writes its outcome or progress, the head row is gone only once the work ran or the job failed, the step chained after it (`queue.enqueue_chain`) starts only after that work, a job that completed reached its target, and the job ends without the stuck-job cleanup.

| Action | Backend |
|---|---|
| `ClaimTask` | `apps/backend/api/jobs/store.py` `claim` -> `_hand_job_to` (hands the unstarted job row to the head: `LongRunningJob.claimed_by_task`) |
| `ClaimJob` | `apps/backend/api/models/long_running_job.py` `LongRunningJob.claim` (UPDATE where `finished=False` and `started_at IS NULL`; None makes the task return) |
| `Work` | an inline head's work, then `LongRunningJob.complete` |
| `Begin` | a fan-out head: `update_progress(current=0, target=N)` and one `enqueue_task` per item (`scan_jobs.scan_photos`, `processing_jobs._begin_photo_scan` and `_queue_per_photo_tasks`, `date_rules_job.reapply_date_rules`, `library_write.write_photos`) |
| `Piece` | a piece: `apps/backend/api/directory_watcher/utils.py` `update_scan_counter(job_id, item=...)` (counts once per `CountedJobItem`, finishes the job at its target) |
| `Succeed` | `store.succeed`, fenced to the holder (#3170); `_job_went_through` queues or cancels the chained step |
| `Crash`, `Lost(TRUE)` | a hard kill, then `apps/backend/api/jobs/pool.py` `Pool.replace` or `Pool.shutdown` -> `store.requeue_worker` -> `store._lost(..., worker_gone=True)` -> `_settle_job` |
| `Stall`, `Renew` | a live attempt misses renewing its lease (`Worker._renew`), and may renew before the reaper |
| `Reaper`, `Lost(FALSE)` | `store.requeue_expired` -> `store._lost(..., worker_gone=False)` -> `_settle_job` |
| `FailStuck` | `apps/backend/api/jobs/cleanup.py` `fail_stuck_jobs` |

Constants: `MaxAttempts`, `MaxCrashes`, `FanOut` (the head fans out to two pieces), `AllowStall`, `Design` (`"fixed"` the code since #3171, `"old"` the code before it, `"reclaim"` the first version of #3171, which reopened the job row at every later claim of the head), and the mutations of `"fixed"`: `TraceCheck = FALSE` (reopen without checking for other tasks or counted items of the job) and `FailOnExpiry = FALSE` (leave the job as it is when the lease expired).

The code (`_settle_job`, in `_lost`'s transaction): when the head's worker is gone and the job left no trace (no other task with its `job_id`, no `CountedJobItem`), the unfinished job row it holds gets `started_at = NULL`, so the retry's `LongRunningJob.claim` takes it over. When the lease expired instead, the attempt may still be alive, so a held job that left no trace is failed: the retry gets None and cancels the chained step, and the stalled attempt's `complete` is refused (the job ended). On the last attempt a held job that left no trace is failed too. A job that left a trace keeps going: its pieces finish it.

| Config | Design | TraceCheck | FailOnExpiry | FanOut | AllowStall | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|
| JobRetry | fixed | TRUE | TRUE | FALSE | TRUE | current code | ok | #6, fixed in #3171 |
| JobRetryFanOut | fixed | TRUE | TRUE | TRUE | TRUE | current code | ok | |
| JobRetryNoReclaim | old | | | FALSE | FALSE | mutation (code before #3171) | SucceededMeansWorked | |
| JobRetryReclaimFanOut | reclaim | | | TRUE | FALSE | mutation (first version of #3171) | NoStuckJob | |
| JobRetryReclaimStall | reclaim | | | FALSE | TRUE | mutation (first version of #3171) | NoTwoAttemptsWork | |
| JobRetryNoTraceCheck | fixed | FALSE | TRUE | TRUE | FALSE | mutation | NoStuckJob | |
| JobRetryNoExpiryFail | fixed | TRUE | FALSE | FALSE | TRUE | mutation | SucceededMeansWorked | |

All run with `MaxAttempts = 3`, `MaxCrashes = 2` and at most one stall.

JobRetry last confirmed against `fix/race-job-retry-takeover` (#3171) on 002f132c5. Not modelled: a fan-out is one step, so a head killed half way through queuing its pieces (some pieces queued, so a trace) leaves the rest unqueued as before; a stalled attempt that fanned out after its job was failed still queues pieces, which count nothing into the ended job; `update_progress` still writes the counters of an ended row.

- #6: up to #3171, after a kill, the retried head task got None from `LongRunningJob.claim`, "succeeded" without working, the next chain step ran, and the job counted as running for 24 h.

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
| `Commit` | one transaction: `apps/backend/api/faces/clustering_gate.py` `lock_clustering`, `classify.delete_clustered_people`, `classify.delete_clusters`, `classify.write_clusters`, `clustering_gate.record_clustering(watermark)` (an unconditional UPDATE) |
| `Delete`, `Write` | mutation only: the delete and the write as separate steps without the lock |

Constants: `Rebuilds`, `MaxFaces`; `Locked = FALSE` is the mutation.

| Config | Rebuilds | MaxFaces | Locked | Checks | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|
| ClusteringGate | {r1, r2} | 3 | TRUE | invariants | current code | ok | |
| ClusteringGateBroken | {r1, r2} | 3 | FALSE | invariants | mutation | NoInterleavedRebuild | |
| ClusteringGateWatermark | {r1, r2} | 3 | TRUE | `WatermarkMonotone` | current code | WatermarkMonotone | #22 |

- #22: two rebuilds can move the face-cluster watermark backwards, because `record_clustering` writes the planned watermark unconditionally.
