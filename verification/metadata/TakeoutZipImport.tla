---- MODULE TakeoutZipImport ----
EXTENDS Naturals, FiniteSets

CONSTANTS KeyByBasename

VARIABLES payloads, source_paths, sidecars, pending, restarted, done_zips

vars == <<payloads, source_paths, sidecars, pending, restarted, done_zips>>

Paths == {"A_year", "A_album", "B_year", "C_other"}
Digests == {"dA", "dB", "dC"}
SidecarIds == {"sA_year", "sA_album", "sB_year"}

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

Init ==
    /\ payloads = {}
    /\ source_paths = [k \in {"A_year", "A_album", "B_year", "C_other", "IMG_001.png"} |-> "none"]
    /\ sidecars = [s \in SidecarIds |-> "none"]
    /\ pending = {}
    /\ restarted = FALSE
    /\ done_zips = {}

IngestMedia(p) ==
    LET d == ExpectedDigest(p)
        k == LookupKey(p)
    IN /\ payloads' = payloads \cup {d}
       /\ source_paths' = [source_paths EXCEPT ![k] = d]
       /\ sidecars' = [s \in SidecarIds |->
             IF s \in pending /\ LookupKey(TargetPath(s)) = k /\ sidecars[s] = "none"
             THEN d ELSE sidecars[s]]
       /\ pending' = {s \in pending : LookupKey(TargetPath(s)) # k}
       /\ UNCHANGED <<restarted, done_zips>>

IngestSidecar(s) ==
    LET k == LookupKey(TargetPath(s))
    IN /\ IF sidecars[s] # "none"
          THEN UNCHANGED <<sidecars, pending>>
          ELSE IF source_paths[k] # "none"
               THEN /\ sidecars' = [sidecars EXCEPT ![s] = source_paths[k]]
                    /\ UNCHANGED pending
               ELSE /\ pending' = pending \cup {s}
                    /\ UNCHANGED sidecars
       /\ UNCHANGED <<payloads, source_paths, restarted, done_zips>>

ProcessZip1Media ==
    /\ "zip1" \notin done_zips
    /\ \E p \in {"A_year", "B_year", "C_other"} : IngestMedia(p)

ProcessZip1Sidecar ==
    /\ "zip1" \notin done_zips
    /\ IngestSidecar("sA_year")

FinishZip1 ==
    /\ "zip1" \notin done_zips
    /\ done_zips' = done_zips \cup {"zip1"}
    /\ UNCHANGED <<payloads, source_paths, sidecars, pending, restarted>>

Restart ==
    /\ "zip1" \in done_zips
    /\ ~restarted
    /\ restarted' = TRUE
    /\ UNCHANGED <<payloads, source_paths, sidecars, pending, done_zips>>

ProcessZip2Media ==
    /\ "zip1" \in done_zips
    /\ IngestMedia("A_album")

ProcessZip2Sidecar ==
    /\ "zip1" \in done_zips
    /\ \E s \in {"sA_album", "sB_year"} : IngestSidecar(s)

FinishZip2 ==
    /\ "zip1" \in done_zips
    /\ done_zips' = done_zips \cup {"zip2"}
    /\ UNCHANGED <<payloads, source_paths, sidecars, pending, restarted>>

Next ==
    \/ ProcessZip1Media
    \/ ProcessZip1Sidecar
    \/ FinishZip1
    \/ Restart
    \/ ProcessZip2Media
    \/ ProcessZip2Sidecar
    \/ FinishZip2

Spec == Init /\ [][Next]_vars

TypeOK ==
    /\ payloads \subseteq Digests
    /\ pending \subseteq SidecarIds
    /\ restarted \in BOOLEAN
    /\ done_zips \subseteq {"zip1", "zip2"}

SidecarsMatchTargetDigest ==
    \A s \in SidecarIds :
        sidecars[s] # "none" => sidecars[s] = ExpectedDigest(TargetPath(s))

PayloadCountBounded ==
    Cardinality(payloads) <= 3

====
