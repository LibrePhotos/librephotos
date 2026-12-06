---- MODULE CopyLock ----
\* "One request makes a given copy and the others are told to come back"
\* (apps/backend/api/sharing/copies.py). Requests w ask for the same missing
\* copy at once (ensure_copy):
\*   Create(w) : take the lock beside the copy.
\*   Stale(w)  : Mode = "file": _is_stale, the lock file is older than
\*               STALE_LOCK_SECONDS. Here: its holder was killed (a live
\*               holder's lock goes stale only past 660 s; not modelled).
\*   Remove(w) : _remove(lock), by path: whatever lock file is there.
\*   Retake(w) : create it again.
\*   Make(w)   : with the lock, os.path.exists(final) again, then
\*               _allow_new_copy and _make: the copy is made, or not
\*               (budget spent: CopyUnavailableError; unreadable file: None).
\*   Release(w): Mode = "file": remove the lock file, by path again.
\*   Kill(w)   : a worker is hard-killed while it holds the lock.
\* Mode = "kernel" is the code: _copy_lock opens one of 1024 stripe files
\* (copy_lock_path: crc32 of "<owner>/<copy name>") and takes an OS lock on it
\* (librephotos.instance_lock.try_lock: flock, or msvcrt.locking on Windows),
\* which the OS drops with its holder, so nobody takes over or removes a lock
\* file. Requests for one copy always share a stripe, so the model's one lock
\* stands for it; a request for another copy on the same stripe is told to
\* come back too (a false 503), which only makes fewer makers and is left out. Mode = "file" is the code before this
\* fix (an O_EXCL file, taken over when old). Mode = "kernelRacy" is the
\* mutation: that lock taken as "is it free?" then "take it", two steps.
EXTENDS Naturals, FiniteSets

CONSTANTS W, Mode

VARIABLES lock, alive, pc, makers, final
vars == <<lock, alive, pc, makers, final>>

Free == "free"

Init ==
  /\ lock = Free
  /\ alive = [w \in W |-> TRUE]
  /\ pc = [w \in W |-> "idle"]
  /\ makers = 0
  /\ final = FALSE

Holding(w) == pc[w] \in {"make", "release"}

Create(w) ==
  /\ pc[w] = "idle" /\ alive[w] /\ ~final
  /\ IF Mode = "kernelRacy"
       THEN /\ pc' = [pc EXCEPT ![w] = IF lock = Free THEN "take" ELSE "busy"]
            /\ UNCHANGED lock
       ELSE IF lock = Free
              THEN /\ lock' = w /\ pc' = [pc EXCEPT ![w] = "make"]
              ELSE /\ pc' = [pc EXCEPT ![w] = IF Mode = "file" THEN "stale" ELSE "busy"]
                   /\ UNCHANGED lock
  /\ UNCHANGED <<alive, makers, final>>

Take(w) ==
  /\ pc[w] = "take"
  /\ lock' = w /\ pc' = [pc EXCEPT ![w] = "make"]
  /\ UNCHANGED <<alive, makers, final>>

IsStale == lock # Free /\ ~alive[lock]

Stale(w) ==
  /\ pc[w] = "stale"
  /\ pc' = [pc EXCEPT ![w] = IF IsStale \/ lock = Free THEN "remove" ELSE "busy"]
  /\ UNCHANGED <<lock, alive, makers, final>>

Remove(w) ==
  /\ pc[w] = "remove"
  /\ lock' = Free
  /\ pc' = [pc EXCEPT ![w] = "retake"]
  /\ UNCHANGED <<alive, makers, final>>

Retake(w) ==
  /\ pc[w] = "retake"
  /\ IF lock = Free
       THEN /\ lock' = w /\ pc' = [pc EXCEPT ![w] = "make"]
       ELSE /\ pc' = [pc EXCEPT ![w] = "busy"] /\ UNCHANGED lock
  /\ UNCHANGED <<alive, makers, final>>

Make(w) ==
  /\ pc[w] = "make" /\ alive[w]
  /\ IF final
       THEN UNCHANGED <<makers, final>>
       ELSE /\ makers' = makers + 1
            /\ \E ok \in BOOLEAN : final' = ok
  /\ pc' = [pc EXCEPT ![w] = "release"]
  /\ UNCHANGED <<lock, alive>>

Release(w) ==
  /\ pc[w] = "release" /\ alive[w]
  /\ lock' = IF Mode = "file" THEN Free ELSE IF lock = w THEN Free ELSE lock
  /\ pc' = [pc EXCEPT ![w] = "done"]
  /\ UNCHANGED <<alive, makers, final>>

Kill(w) ==
  /\ Holding(w) /\ alive[w]
  /\ alive' = [alive EXCEPT ![w] = FALSE]
  /\ pc' = [pc EXCEPT ![w] = "dead"]
  /\ lock' = IF Mode # "file" /\ lock = w THEN Free ELSE lock
  /\ UNCHANGED <<makers, final>>

Next == \E w \in W :
  Create(w) \/ Take(w) \/ Stale(w) \/ Remove(w) \/ Retake(w) \/ Make(w) \/ Release(w) \/ Kill(w)

Spec == Init /\ [][Next]_vars

TypeOK == lock \in W \cup {Free}

Making(w) == pc[w] = "make" /\ alive[w] /\ ~final

\* At most one live request makes the copy at a time.
OneMaker == Cardinality({w \in W : Making(w)}) <= 1
====
