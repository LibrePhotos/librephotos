---- MODULE TakeoutZipImport ----
EXTENDS Naturals, FiniteSets

CONSTANTS KeyByBasename, DedupeByDigest

VARIABLES
    disk_files,
    payloads,
    source_paths,
    sidecars,
    pending,
    done_zips,
    ckpt_payloads,
    ckpt_source_paths,
    ckpt_sidecars,
    ckpt_pending,
    ckpt_done_zips,
    restarted

vars == <<
    disk_files,
    payloads,
    source_paths,
    sidecars,
    pending,
    done_zips,
    ckpt_payloads,
    ckpt_source_paths,
    ckpt_sidecars,
    ckpt_pending,
    ckpt_done_zips,
    restarted
>>

Paths == {"A_year", "A_album", "B_year", "C_other"}
Digests == {"dA", "dB", "dC"}
SidecarIds == {"sA_year", "sA_album", "sB_year"}
LookupKeys == {"A_year", "A_album", "B_year", "C_other", "IMG_001.png"}

TargetPath(s) ==
    IF s = "sA_year" THEN "A_year"
    ELSE IF s = "sA_album" THEN "A_album"
    ELSE "B_year"

ExpectedDigest(p) ==
    IF p \in {"A_year", "A_album"} THEN "dA"
    ELSE IF p = "B_year" THEN "dB"
    ELSE "dC"

LookupKey(p) ==
    IF KeyByBasename /\ p \in {"A_year", "C_other"} THEN "IMG_001.png"
    ELSE p

EmptySourcePaths == [k \in LookupKeys |-> "none"]
EmptySidecars == [s \in SidecarIds |-> "none"]

Init ==
    /\ disk_files = [p \in Paths |-> "none"]
    /\ payloads = {}
    /\ source_paths = EmptySourcePaths
    /\ sidecars = EmptySidecars
    /\ pending = {}
    /\ done_zips = {}
    /\ ckpt_payloads = {}
    /\ ckpt_source_paths = EmptySourcePaths
    /\ ckpt_sidecars = EmptySidecars
    /\ ckpt_pending = {}
    /\ ckpt_done_zips = {}
    /\ restarted = FALSE

IngestMedia(p) ==
    LET d == ExpectedDigest(p)
        k == LookupKey(p)
        already_stored == DedupeByDigest /\ (d \in payloads \/ \E q \in Paths : disk_files[q] = d)
    IN /\ disk_files' = IF already_stored THEN disk_files ELSE [disk_files EXCEPT ![p] = d]
       /\ payloads' = payloads \cup {d}
       /\ source_paths' = [source_paths EXCEPT ![k] = d]
       /\ sidecars' = [s \in SidecarIds |->
             IF s \in pending /\ LookupKey(TargetPath(s)) = k /\ sidecars[s] = "none"
             THEN d ELSE sidecars[s]]
       /\ pending' = {s \in pending : LookupKey(TargetPath(s)) # k}
       /\ UNCHANGED <<done_zips, ckpt_payloads, ckpt_source_paths, ckpt_sidecars, ckpt_pending, ckpt_done_zips, restarted>>

IngestSidecar(s) ==
    LET k == LookupKey(TargetPath(s))
    IN /\ IF sidecars[s] # "none"
          THEN UNCHANGED <<sidecars, pending>>
          ELSE IF source_paths[k] # "none"
               THEN /\ sidecars' = [sidecars EXCEPT ![s] = source_paths[k]]
                    /\ UNCHANGED pending
               ELSE /\ pending' = pending \cup {s}
                    /\ UNCHANGED sidecars
       /\ UNCHANGED <<disk_files, payloads, source_paths, done_zips, ckpt_payloads, ckpt_source_paths, ckpt_sidecars, ckpt_pending, ckpt_done_zips, restarted>>

ProcessZip1Media ==
    /\ "zip1" \notin done_zips
    /\ \E p \in {"A_year", "B_year", "C_other"} : IngestMedia(p)

ProcessZip1Sidecar ==
    /\ "zip1" \notin done_zips
    /\ IngestSidecar("sA_year")

FinishZip1 ==
    /\ "zip1" \notin done_zips
    /\ done_zips' = done_zips \cup {"zip1"}
    /\ ckpt_payloads' = payloads
    /\ ckpt_source_paths' = source_paths
    /\ ckpt_sidecars' = sidecars
    /\ ckpt_pending' = pending
    /\ ckpt_done_zips' = done_zips \cup {"zip1"}
    /\ UNCHANGED <<disk_files, payloads, source_paths, sidecars, pending, restarted>>

Restart ==
    /\ ~restarted
    /\ restarted' = TRUE
    /\ payloads' = ckpt_payloads
    /\ source_paths' = ckpt_source_paths
    /\ sidecars' = ckpt_sidecars
    /\ pending' = ckpt_pending
    /\ done_zips' = ckpt_done_zips
    /\ UNCHANGED <<disk_files, ckpt_payloads, ckpt_source_paths, ckpt_sidecars, ckpt_pending, ckpt_done_zips>>

ProcessZip2Media ==
    /\ "zip1" \in done_zips
    /\ "zip2" \notin done_zips
    /\ IngestMedia("A_album")

ProcessZip2Sidecar ==
    /\ "zip1" \in done_zips
    /\ "zip2" \notin done_zips
    /\ \E s \in {"sA_album", "sB_year"} : IngestSidecar(s)

FinishZip2 ==
    /\ "zip1" \in done_zips
    /\ "zip2" \notin done_zips
    /\ done_zips' = done_zips \cup {"zip2"}
    /\ ckpt_payloads' = payloads
    /\ ckpt_source_paths' = source_paths
    /\ ckpt_sidecars' = sidecars
    /\ ckpt_pending' = pending
    /\ ckpt_done_zips' = done_zips \cup {"zip2"}
    /\ UNCHANGED <<disk_files, payloads, source_paths, sidecars, pending, restarted>>

Done ==
    /\ "zip2" \in done_zips
    /\ UNCHANGED vars

Next ==
    \/ ProcessZip1Media
    \/ ProcessZip1Sidecar
    \/ FinishZip1
    \/ Restart
    \/ ProcessZip2Media
    \/ ProcessZip2Sidecar
    \/ FinishZip2
    \/ Done

Spec == Init /\ [][Next]_vars

TypeOK ==
    /\ disk_files \in [Paths -> Digests \cup {"none"}]
    /\ payloads \subseteq Digests
    /\ pending \subseteq SidecarIds
    /\ done_zips \subseteq {"zip1", "zip2"}
    /\ ckpt_payloads \subseteq Digests
    /\ ckpt_pending \subseteq SidecarIds
    /\ ckpt_done_zips \subseteq {"zip1", "zip2"}
    /\ restarted \in BOOLEAN

SidecarsMatchTargetDigest ==
    \A s \in SidecarIds :
        sidecars[s] # "none" => sidecars[s] = ExpectedDigest(TargetPath(s))

NoDuplicateDigestPaths ==
    \A p1, p2 \in Paths :
        (disk_files[p1] # "none" /\ disk_files[p1] = disk_files[p2]) => p1 = p2

====
