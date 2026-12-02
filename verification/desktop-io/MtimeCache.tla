----------------------------- MODULE MtimeCache -----------------------------
(* The desktop caches renders of a file by its modification time:
   - Rust memory LRU Key{path, mtime, kind, w, h} (pipeline.rs:22, :222-239);
   - Rust disk cache id "{kind}|{w}x{h}|{mtime}|{size}|{path}" (pipeline.rs:131);
   - tile slots by (path, mtime) and tile image id (path, mtime, size) (tiles/mod.rs:121, :289-325);
   - the webview: lpview:// URLs carry v=modifiedMs and answer
     "Cache-Control: max-age=31536000, immutable" (ipc.ts:41-51, protocol.rs:38);
     the JS imageCache and useProgressiveImage token are keyed the same way.
   A rotate (ops.rs:28) rewrites the file and returns its new mtime. The file system
   keeps mtime at a granularity: 100 ns on NTFS, 1 ns on APFS/ext4, 1 s on HFS+,
   2 s on FAT32 (camera SD cards). Rotations patch EXIF in place, so the size stays.
   Promise: a picture served after a rotate shows the file as it is now.          *)
EXTENDS Integers

CONSTANTS Coarse, Fix, TimesBack, MaxRot, MaxTick

VARIABLES clock, version, mtime, cache, rendering, served, rots

vars == <<clock, version, mtime, cache, rendering, served, rots>>

Init ==
  /\ clock = 1 /\ version = 0 /\ mtime = 0
  /\ cache = [m \in 0..(MaxTick + MaxRot + 1) |-> -1]
  /\ rendering = [busy |-> FALSE, key |-> 0, saw |-> 0]
  /\ served = "none" /\ rots = 0

\* Wall time moves on by one mtime granule.
Tick == clock < MaxTick /\ clock' = clock + 1 /\ UNCHANGED <<version, mtime, cache, rendering, served, rots>>

\* rotate_file writes the file; the file system stamps it. With Fix, filelock::move_mtime_past
\* (after replace_file and rotate_file) sets it to max(now, old mtime + MTIME_STEP) when it is
\* not newer. A stamp that is not newer means clock <= mtime here, so that is mtime + 1.
\* replace_file copies the old file's attributes to the new one. TimesBack: that copy brings the
\* old mtime along after everything else; the code copies no times, and copies before it writes.
Rotate ==
  /\ rots < MaxRot
  /\ version' = version + 1
  /\ mtime' = LET stamp == IF Coarse THEN clock ELSE mtime + 1
              IN IF TimesBack THEN mtime
                 ELSE IF Fix /\ stamp <= mtime THEN mtime + 1 ELSE stamp
  /\ rots' = rots + 1
  /\ UNCHANGED <<clock, cache, rendering, served>>

\* A request misses every cache: submit_with stats the file (the key), the decoder reads it later.
StartRender ==
  /\ ~rendering.busy /\ cache[mtime] = -1
  /\ rendering' = [busy |-> TRUE, key |-> mtime, saw |-> 0]
  /\ UNCHANGED <<clock, version, mtime, cache, served, rots>>
FinishRender ==
  /\ rendering.busy
  /\ cache' = [cache EXCEPT ![rendering.key] = version]
  /\ rendering' = [busy |-> FALSE, key |-> 0, saw |-> 0]
  /\ UNCHANGED <<clock, version, mtime, served, rots>>

\* The stage or grid asks for the picture under the mtime it holds now; a hit is served as is.
Serve ==
  /\ cache[mtime] # -1
  /\ served' = (IF cache[mtime] = version THEN "current" ELSE "stale")
  /\ UNCHANGED <<clock, version, mtime, cache, rendering, rots>>

Next == Tick \/ Rotate \/ StartRender \/ FinishRender \/ Serve

Spec == Init /\ [][Next]_vars

TypeOK == served \in {"none", "current", "stale"} /\ version \in 0..MaxRot

NeverStale == served # "stale"
=============================================================================
