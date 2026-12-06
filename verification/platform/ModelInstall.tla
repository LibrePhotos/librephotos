---------------------------- MODULE ModelInstall ----------------------------
(* The files of one model in data_models, fetched by two workers.            *)
(* apps/backend/api/runtime/ml_models.py                                     *)
(*  Take    : _model_download_lock, an OS file lock the OS drops when the    *)
(*            holder dies. Second disjunct: after _LOCK_WAIT_SECONDS a       *)
(*            waiter goes ahead without it (a very slow holder).             *)
(*  Check   : _install_model: _flatten_wrapper_dir (the repair of a zip that *)
(*            was unpacked with its wrapper folder), _model_target_exists.   *)
(*  Unwrap  : _flatten_wrapper_dir, one rename per step: the wrapper aside,  *)
(*            then each of its two files up.                                 *)
(*  Fetch   : _download_file into a .part file of its own, resumed with a    *)
(*            Range request after a cut connection, and for a zip            *)
(*            _unpack_archive in a staging folder of its own.                *)
(*  Aside, Publish : _replace_dir of a zip. A folder cannot replace a        *)
(*            non-empty one, on POSIX or Windows, so the target moves aside  *)
(*            first. A plain file (Zipped = FALSE: OpenCLIP, the captioner)  *)
(*            is one os.replace.                                             *)
(*  Kill, Retry : SIGKILL, OOM or a stopped container; the files stay. The   *)
(*            task runs again, or the next job fetches the model.            *)
(*  Sleep   : the computer sleeps for longer than ABANDONED_AFTER_SECONDS,   *)
(*            so what a running download wrote last looks abandoned until it *)
(*            writes again.                                                  *)
(*  Sweep   : remove_abandoned_downloads (daily, and at once after a sleep): *)
(*            what nobody wrote to for ABANDONED_AFTER_SECONDS, with         *)
(*            SweepLock only while the sweep can take the model's lock.      *)
(* target: "wrapped" is the old layout, "unwrapping" and "half" the repair   *)
(* cut short, "partial" an unpack into the target itself, "truncated" a      *)
(* plain file without its beginning.                                         *)
(* temp[d]: "ok"; "gone": the sweep deleted what d wrote; "cut": the resumed *)
(* download went on in a new, empty file.                                    *)
(* Switches, FALSE or the named value being a mutation: InPlace = TRUE       *)
(* unpacks into the target; ResumeUnwrap = FALSE neither notices nor         *)
(* finishes a repair cut short, Sweeps = FALSE never deletes leftovers (both *)
(* the code before 1.8.0); SweepByAge = FALSE deletes every temporary path;  *)
(* SizeCheck = FALSE compares what was received, not what is on disk.        *)
EXTENDS Naturals
CONSTANTS Downloads, MaxKills, MaxSleeps, Old, Zipped, InPlace, ResumeUnwrap,
          SweepByAge, SweepLock, SizeCheck, Sweeps
VARIABLES target, lock, pc, temp, aged, left, sweptLive, kills, sleeps
vars == <<target, lock, pc, temp, aged, left, sweptLive, kills, sleeps>>
None == "none"

TypeOK ==
  /\ target \in {"none", "wrapped", "unwrapping", "half", "partial",
                 "truncated", "whole"}
  /\ lock \in Downloads \cup {None}
  /\ pc \in [Downloads -> {"start", "check", "unwrap", "fetch", "staged",
                           "aside", "inplace", "done", "dead"}]
  /\ temp \in [Downloads -> {"ok", "gone", "cut"}]
  /\ aged \in [Downloads -> BOOLEAN]
  /\ left \in 0..MaxKills /\ sweptLive \in BOOLEAN
  /\ kills \in 0..MaxKills /\ sleeps \in 0..MaxSleeps

Init == /\ target = Old /\ lock = None /\ pc = [d \in Downloads |-> "start"]
        /\ temp = [d \in Downloads |-> "ok"]
        /\ aged = [d \in Downloads |-> FALSE]
        /\ left = 0 /\ sweptLive = FALSE /\ kills = 0 /\ sleeps = 0

(* _model_target_exists: a *.onnx in the folder (and no .unwrap beside it).  *)
Installed == \/ target \in {"whole", "partial", "truncated"}
             \/ target = "half" /\ ~ResumeUnwrap
NeedsUnwrap == target \in {"wrapped", "unwrapping"} \/ (target = "half" /\ ResumeUnwrap)

Go(d, to) == pc' = [pc EXCEPT ![d] = to]
Release(d) == lock' = IF lock = d THEN None ELSE lock
HasTemp(d) == pc[d] \in {"fetch", "staged", "aside"}
Writes(d) == aged' = [aged EXCEPT ![d] = FALSE]
(* Its files are gone: the download fails, and is tried again.               *)
Fails(d) == /\ Go(d, "dead") /\ Release(d) /\ temp' = [temp EXCEPT ![d] = "ok"]

Take(d) ==
  /\ pc[d] = "start" /\ Go(d, "check")
  /\ \/ lock = None /\ lock' = d
     \/ lock # None /\ pc[lock] = "fetch" /\ UNCHANGED lock
  /\ UNCHANGED <<target, temp, aged, left, sweptLive, kills, sleeps>>

Check(d) ==
  /\ pc[d] = "check"
  /\ CASE NeedsUnwrap ->
            /\ target' = IF target = "wrapped" THEN "unwrapping" ELSE target
            /\ Go(d, "unwrap") /\ UNCHANGED lock
       [] Installed -> Go(d, "done") /\ Release(d) /\ UNCHANGED target
       [] OTHER -> /\ target' = IF InPlace THEN "partial" ELSE target
                   /\ Go(d, IF InPlace THEN "inplace" ELSE "fetch")
                   /\ UNCHANGED lock
  /\ UNCHANGED <<temp, aged, left, sweptLive, kills, sleeps>>

Unwrap(d) ==
  /\ pc[d] = "unwrap"
  /\ IF target = "unwrapping" THEN target' = "half" /\ UNCHANGED pc
     ELSE target' = "whole" /\ Go(d, "check")
  /\ UNCHANGED <<lock, temp, aged, left, sweptLive, kills, sleeps>>

Fetch(d) ==
  /\ pc[d] = "fetch" /\ Writes(d)
  /\ IF temp[d] = "gone" /\ SizeCheck THEN Fails(d)
     ELSE /\ Go(d, "staged") /\ UNCHANGED lock
          /\ temp' = [temp EXCEPT ![d] = IF @ = "gone" THEN "cut" ELSE @]
  /\ UNCHANGED <<target, left, sweptLive, kills, sleeps>>
Aside(d) ==
  /\ pc[d] = "staged" /\ Zipped /\ Writes(d)
  /\ IF temp[d] # "ok" THEN Fails(d) /\ UNCHANGED target
     ELSE target' = "none" /\ Go(d, "aside") /\ UNCHANGED <<lock, temp>>
  /\ UNCHANGED <<left, sweptLive, kills, sleeps>>
Publish(d) ==
  /\ pc[d] = (IF InPlace THEN "inplace" ELSE IF Zipped THEN "aside" ELSE "staged")
  /\ Writes(d)
  /\ IF temp[d] = "gone" THEN Fails(d) /\ UNCHANGED target
     ELSE /\ target' = IF temp[d] = "cut" THEN "truncated" ELSE "whole"
          /\ Go(d, "done") /\ Release(d) /\ UNCHANGED temp
  /\ UNCHANGED <<left, sweptLive, kills, sleeps>>

Kill(d) ==
  /\ pc[d] \in {"check", "unwrap", "fetch", "staged", "aside", "inplace"}
  /\ kills < MaxKills /\ kills' = kills + 1
  /\ left' = left + (IF HasTemp(d) /\ temp[d] # "gone" THEN 1 ELSE 0)
  /\ Fails(d) /\ Writes(d)
  /\ UNCHANGED <<target, sweptLive, sleeps>>
Retry(d) ==
  /\ pc[d] = "dead" /\ Go(d, "start")
  /\ UNCHANGED <<target, lock, temp, aged, left, sweptLive, kills, sleeps>>

Sleep ==
  /\ sleeps < MaxSleeps /\ sleeps' = sleeps + 1
  /\ aged' = [d \in Downloads |-> HasTemp(d)]
  /\ UNCHANGED <<target, lock, pc, temp, left, sweptLive, kills>>
Swept == {d \in Downloads : /\ HasTemp(d) /\ temp[d] # "gone"
                            /\ aged[d] \/ ~SweepByAge}
Sweep ==
  /\ Sweeps /\ (SweepLock => lock = None) /\ (left > 0 \/ Swept # {})
  /\ left' = 0
  /\ temp' = [d \in Downloads |-> IF d \in Swept THEN "gone" ELSE temp[d]]
  /\ sweptLive' = (sweptLive \/ lock \in Swept)
  /\ UNCHANGED <<target, lock, pc, aged, kills, sleeps>>

Step(d) == Take(d) \/ Check(d) \/ Unwrap(d) \/ Fetch(d) \/ Aside(d)
           \/ Publish(d) \/ Retry(d)
Next == (\E d \in Downloads : Step(d) \/ Kill(d)) \/ Sleep \/ Sweep
Spec == /\ Init /\ [][Next]_vars
        /\ \A d \in Downloads : WF_vars(Step(d))
        /\ WF_vars(Sweep)

(* What counts as installed is whole, unless its repair runs right now.      *)
NothingPartialCounts ==
  Installed => \/ target = "whole"
               \/ \E d \in Downloads : pc[d] \in {"unwrap", "inplace"}
(* The sweep never deletes the files of a download that holds the lock,      *)
(* however long the computer slept.                                          *)
NoLiveSwept == ~sweptLive
(* The model gets there, and nothing a killed download left stays for good.  *)
EndsWhole == <>[](target = "whole")
LeftoversGo == <>[](left = 0)
=============================================================================
