--------------------------- MODULE TranscodeCache ---------------------------
(* The disk cache of transcoded videos (api/video/transcode_cache.py).

   A conversion c runs in any web process: after a live stream,
   VideoTranscoder._cache_after_streaming calls ensure_cached, which starts
   run_transcode in a daemon thread.
   CheckFinal(c,v)  ensure_cached: os.path.isfile(final) is False.
   Count(c)         _claim: _in_flight(root) < _max_concurrent(), a count of
                    the *.part names in os.listdir.  A separate step from
                    Create unless Locked.
   Create(c)        _claim: os.open(final + ".part", O_CREAT | O_EXCL).
                    ffmpeg then writes to that inode through its own fd.
   Finish(c)        ffmpeg exits 0 (run_transcode after _watch).
   Publish(c)       os.replace(part, final): by NAME, so it moves whatever
                    inode ".part" names now; OSError (nothing) if it is gone.
   Kill(c)          the process dies; its part-file stays.
   DropStale(v)     _drop_stale_parts: a part not written for 6 h goes
                    (enabled only for the part of a dead writer).
   Discard(v)       transcode_cache.discard: os.remove(final), os.remove(part);
                    called by the rescan rebuild (_render_thumbnails), the
                    probe repair (_repair_probed_video,
                    _rebuild_made_before_probe), the file re-key and photo
                    deletion.  On POSIX the writer keeps its fd to the
                    unlinked inode and goes on writing.

   Fix = TRUE (the code since 1.8.0): each conversion writes its own
   "<hash>.mp4.<token>.part" (_claim_output); the O_EXCL claim marker
   "<hash>.mp4.claim" holds the token; discard removes final and the
   marker; Publish (_finish) renames its own output only while the marker
   holds its token (else deletes it); the cap counts output files.
   Locked = TRUE (the code since 1.8.0): Count and Create, Publish and
   Discard under one cross-process file lock (_locked,
   ".transcode-cache.lock").  Both FALSE is the code before 1.8.0.  *)
EXTENDS Naturals, FiniteSets

CONSTANTS Convs, Videos, MaxConcurrent, MaxDiscards, Locked, Fix

NONE == "none"
Inodes == 1..Cardinality(Convs)

VARIABLES pc, vid, ino, part, marker, outputs, final, state, born, epoch,
          discards, nextIno

vars == <<pc, vid, ino, part, marker, outputs, final, state, born, epoch,
          discards, nextIno>>

TypeOK ==
  /\ pc \in [Convs -> {"idle", "checked", "counted", "running", "finished", "done", "dead"}]
  /\ vid \in [Convs -> Videos \cup {NONE}]
  /\ ino \in [Convs -> Inodes \cup {0}]
  /\ part \in [Videos -> Inodes \cup {0}]
  /\ marker \in [Videos -> Convs \cup {NONE}]
  /\ outputs \subseteq Inodes
  /\ final \in [Videos -> Inodes \cup {0}]
  /\ state \in [Inodes -> {"free", "writing", "complete", "dead"}]
  /\ discards \in 0..MaxDiscards

Init ==
  /\ pc = [c \in Convs |-> "idle"]
  /\ vid = [c \in Convs |-> NONE]
  /\ ino = [c \in Convs |-> 0]
  /\ part = [v \in Videos |-> 0]
  /\ marker = [v \in Videos |-> NONE]
  /\ outputs = {}
  /\ final = [v \in Videos |-> 0]
  /\ state = [i \in Inodes |-> "free"]
  /\ born = [i \in Inodes |-> 0]
  /\ epoch = [v \in Videos |-> 0]
  /\ discards = 0
  /\ nextIno = 1

\* What _in_flight counts: the *.part names in the directory.
InFlight == IF Fix THEN Cardinality(outputs)
            ELSE Cardinality({v \in Videos : part[v] # 0})

Taken(v) == IF Fix THEN marker[v] # NONE ELSE part[v] # 0

CheckFinal(c, v) ==
  /\ pc[c] = "idle" /\ final[v] = 0
  /\ pc' = [pc EXCEPT ![c] = "checked"] /\ vid' = [vid EXCEPT ![c] = v]
  /\ UNCHANGED <<ino, part, marker, outputs, final, state, born, epoch, discards, nextIno>>

\* The O_EXCL create (with Fix: the claim marker plus the own output file).
Claim(c) ==
  LET v == vid[c] IN
  /\ ~Taken(v)
  /\ ino' = [ino EXCEPT ![c] = nextIno]
  /\ state' = [state EXCEPT ![nextIno] = "writing"]
  /\ born' = [born EXCEPT ![nextIno] = epoch[v]]
  /\ nextIno' = nextIno + 1
  /\ IF Fix THEN /\ marker' = [marker EXCEPT ![v] = c]
                 /\ outputs' = outputs \cup {nextIno}
                 /\ UNCHANGED part
            ELSE /\ part' = [part EXCEPT ![v] = nextIno]
                 /\ UNCHANGED <<marker, outputs>>
  /\ pc' = [pc EXCEPT ![c] = "running"]
  /\ UNCHANGED <<vid, final, epoch, discards>>

GiveUp(c) ==
  /\ pc' = [pc EXCEPT ![c] = "done"]
  /\ UNCHANGED <<vid, ino, part, marker, outputs, final, state, born, epoch, discards, nextIno>>

Count(c) ==
  /\ pc[c] = "checked"
  /\ IF InFlight >= MaxConcurrent THEN GiveUp(c)
     ELSE IF Locked THEN (Claim(c) \/ (Taken(vid[c]) /\ GiveUp(c)))
     ELSE /\ pc' = [pc EXCEPT ![c] = "counted"]
          /\ UNCHANGED <<vid, ino, part, marker, outputs, final, state, born, epoch, discards, nextIno>>

Create(c) ==
  /\ pc[c] = "counted"
  /\ Claim(c) \/ (Taken(vid[c]) /\ GiveUp(c))

Finish(c) ==
  /\ pc[c] = "running"
  /\ state' = [state EXCEPT ![ino[c]] = "complete"]
  /\ pc' = [pc EXCEPT ![c] = "finished"]
  /\ UNCHANGED <<vid, ino, part, marker, outputs, final, born, epoch, discards, nextIno>>

Publish(c) ==
  LET v == vid[c] IN
  /\ pc[c] = "finished"
  /\ IF Fix
       THEN /\ outputs' = outputs \ {ino[c]}
            /\ IF marker[v] = c
                 THEN final' = [final EXCEPT ![v] = ino[c]] /\ marker' = [marker EXCEPT ![v] = NONE]
                 ELSE UNCHANGED <<final, marker>>
            /\ UNCHANGED part
       ELSE /\ IF part[v] # 0
                 THEN final' = [final EXCEPT ![v] = part[v]] /\ part' = [part EXCEPT ![v] = 0]
                 ELSE UNCHANGED <<final, part>>
            /\ UNCHANGED <<marker, outputs>>
  /\ pc' = [pc EXCEPT ![c] = "done"]
  /\ UNCHANGED <<vid, ino, state, born, epoch, discards, nextIno>>

Kill(c) ==
  /\ pc[c] \in {"running", "finished"}
  /\ state' = [state EXCEPT ![ino[c]] = IF @ = "complete" THEN @ ELSE "dead"]
  /\ pc' = [pc EXCEPT ![c] = "dead"]
  /\ UNCHANGED <<vid, ino, part, marker, outputs, final, born, epoch, discards, nextIno>>

Dead(i) == \A c \in Convs : ino[c] = i => pc[c] = "dead"

DropStale(v) ==
  \/ /\ ~Fix /\ part[v] # 0 /\ Dead(part[v])
     /\ part' = [part EXCEPT ![v] = 0]
     /\ UNCHANGED <<pc, vid, ino, marker, outputs, final, state, born, epoch, discards, nextIno>>
  \/ /\ Fix /\ \E i \in outputs : Dead(i) /\ outputs' = outputs \ {i}
     /\ marker' = [w \in Videos |-> IF marker[w] # NONE /\ pc[marker[w]] = "dead" THEN NONE ELSE marker[w]]
     /\ UNCHANGED <<pc, vid, ino, part, final, state, born, epoch, discards, nextIno>>

Discard(v) ==
  /\ discards < MaxDiscards
  /\ final' = [final EXCEPT ![v] = 0]
  /\ part' = [part EXCEPT ![v] = 0]
  /\ marker' = [marker EXCEPT ![v] = NONE]
  /\ epoch' = [epoch EXCEPT ![v] = @ + 1]
  /\ discards' = discards + 1
  /\ UNCHANGED <<pc, vid, ino, outputs, state, born, nextIno>>

Next ==
  \/ \E c \in Convs, v \in Videos : CheckFinal(c, v)
  \/ \E c \in Convs : Count(c) \/ Create(c) \/ Finish(c) \/ Publish(c) \/ Kill(c)
  \/ \E v \in Videos : DropStale(v) \/ Discard(v)

Spec == Init /\ [][Next]_vars

\* cached_path serves only a conversion ffmpeg finished.
ServedIsComplete == \A v \in Videos : final[v] # 0 => state[final[v]] = "complete"

\* A discarded copy does not come back: what is served began after the last discard.
ServedIsFresh == \A v \in Videos : final[v] # 0 => born[final[v]] = epoch[v]

\* TRANSCODE_CACHE_MAX_CONCURRENT: background conversions alive at once.
CapHolds == Cardinality({c \in Convs : pc[c] = "running"}) <= MaxConcurrent
=============================================================================
