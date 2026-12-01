---- MODULE NextcloudChange ----
\* "A remote Nextcloud change imports once, and a partially downloaded file is
\* never indexed." One remote file; its version on the server is rv. The
\* user's photo of it holds the content version pv (0: not imported).
\*   Snap      : scan_photos -> indexed_paths(user, root) and
\*               recorded_reads(root), read once before any download
\*               (apps/backend/nextcloud/directory_watcher.py).
\*   Compare   : _sync_local_copies -> compare_local_copy: MISSING / CHANGED
\*               (size or older mtime) / CURRENT. CURRENT, indexed and read as
\*               it is (_read_as_it_is) is skipped; CURRENT otherwise is
\*               processed; the rest is downloaded.
\*   Write/Move: download() writes .nextcloud-<uuid>.part, then os.replace
\*               onto the local path. Download = "direct" is the mutation:
\*               written in place.
\*   Process   : handle_new_image(user, path) in the loop after every
\*               download: the photo takes the file's content, and the File
\*               row records the mtime it read (indexed_mtimes.record).
\*   Stop      : the worker is killed, the lease is lost, or the user cancels
\*               (stop_if_cancelled): every download of the pass is done, the
\*               processing of the rest is not.
\*   Other     : another scan that walks the same folder reads the file.
\* Skip = "content" is the code: skip only when the photo was made from the
\* file as it is now (the File row's recorded indexed_mtime_ns equals the
\* copy's st_mtime_ns). Skip = "path" is the code before this fix: skip a
\* CURRENT copy whose path is indexed.
EXTENDS Naturals

CONSTANTS Skip, Download, MaxScans, MaxVersion

VARIABLES rv, lv, pv, other, pc, snapIndexed, todo, scans, cleanRun, dirty
vars == <<rv, lv, pv, other, pc, snapIndexed, todo, scans, cleanRun, dirty>>

Partial == 99

Init ==
  /\ rv = 1
  /\ lv = 0
  /\ pv = 0
  /\ other = 0
  /\ pc = "idle"
  /\ snapIndexed = FALSE
  /\ todo = FALSE
  /\ scans = 0
  /\ cleanRun = FALSE
  /\ dirty = FALSE

\* Someone changes the photo on the Nextcloud server.
Change ==
  /\ rv < MaxVersion
  /\ rv' = rv + 1
  /\ cleanRun' = FALSE
  /\ dirty' = TRUE
  /\ UNCHANGED <<lv, pv, other, pc, snapIndexed, todo, scans>>

StartScan ==
  /\ pc = "idle" /\ scans < MaxScans
  /\ scans' = scans + 1
  /\ pc' = "snap"
  /\ cleanRun' = FALSE
  /\ dirty' = FALSE
  /\ UNCHANGED <<rv, lv, pv, other, snapIndexed, todo>>

Snap ==
  /\ pc = "snap"
  /\ snapIndexed' = (pv # 0)
  /\ pc' = "compare"
  /\ UNCHANGED <<rv, lv, pv, other, todo, scans, cleanRun, dirty>>

Skipped ==
  IF Skip = "path" THEN snapIndexed ELSE snapIndexed /\ pv = lv

\* compare_local_copy against the listing the walk took; the listing is
\* fresh enough here (rv as now): a later change is the next scan's.
Compare ==
  /\ pc = "compare"
  /\ IF lv = rv
       THEN /\ todo' = ~Skipped
            /\ pc' = "process"
       ELSE /\ pc' = "download"
            /\ UNCHANGED todo
  /\ UNCHANGED <<rv, lv, pv, other, snapIndexed, scans, cleanRun, dirty>>

DownloadWrite ==
  /\ pc = "download"
  /\ IF Download = "direct"
       THEN /\ lv' = Partial /\ pc' = "move"
       ELSE /\ pc' = "move" /\ UNCHANGED lv
  /\ UNCHANGED <<rv, pv, other, snapIndexed, todo, scans, cleanRun, dirty>>

DownloadMove ==
  /\ pc = "move"
  /\ lv' = rv
  /\ todo' = TRUE
  /\ pc' = "process"
  /\ UNCHANGED <<rv, pv, other, snapIndexed, scans, cleanRun, dirty>>

Process ==
  /\ pc = "process"
  /\ IF todo THEN pv' = lv ELSE UNCHANGED pv
  /\ pc' = "finish"
  /\ UNCHANGED <<rv, lv, other, snapIndexed, todo, scans, cleanRun, dirty>>

Finish ==
  /\ pc = "finish"
  /\ pc' = "idle"
  /\ todo' = FALSE
  /\ cleanRun' = ~dirty
  /\ UNCHANGED dirty
  /\ UNCHANGED <<rv, lv, pv, other, snapIndexed, scans>>

\* Killed, lease lost or cancelled: the in-memory lists go, the files stay.
\* A direct download killed mid-write leaves the partial file in place.
Stop ==
  /\ pc \in {"snap", "compare", "download", "move", "process"}
  /\ pc' = "idle"
  /\ todo' = FALSE
  /\ UNCHANGED <<rv, lv, pv, other, snapIndexed, scans, cleanRun, dirty>>

Other ==
  /\ lv # 0
  /\ other' = lv
  /\ UNCHANGED <<rv, lv, pv, pc, snapIndexed, todo, scans, cleanRun, dirty>>

Next ==
  Change \/ StartScan \/ Snap \/ Compare \/ DownloadWrite \/ DownloadMove
  \/ Process \/ Finish \/ Stop \/ Other

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ rv \in 1..MaxVersion
  /\ lv \in (0..MaxVersion) \cup {Partial}
  /\ pc \in {"idle", "snap", "compare", "download", "move", "process", "finish"}

\* A scan that ran to its end, with no change on the server since it began,
\* leaves the photo showing the server's version.
CompleteScanImportsTheChange == cleanRun => pv = rv

NeverIndexesAPartialFile == pv # Partial /\ other # Partial
====
