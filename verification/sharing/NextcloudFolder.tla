---- MODULE NextcloudFolder ----
\* "Downloads of one account are never read by a Nextcloud scan of another, and
\*  an account keeps the folder it has."
\* The folders below nextcloud_media, over an upgrade. Up to 1.7.0 (phase "old")
\* a scan used the folder of the account's current name, and a library scan of
\* the data folder by one account (scanner, an admin) read every download too.
\* The scanner can itself be the first account of a name.
\*   OldScan(u, i) : the download and import of 1.7.0 into the folder of the name.
\*                   i indexes the new file first: u, or the scanner whose library
\*                   scan came between the download and the import.
\*   Download(u)   : a first download into an unused folder that the scanner indexed
\*                   and u did not import yet (u is pending until it does).
\*   LibraryScan(f) : the library scan gives the scanner photos of the files in f.
\*   StopScanning  : the scanner gets another folder to scan.
\*   Disconnect    : the scanner removes its Nextcloud settings.
\*   Rename(u), Delete, Create : an account gets another name, the first one goes
\*                   to "deleted", and a second one gets a name that is free. With
\*                   Ids = "reused" it also gets the id of the first one, as SQLite
\*                   can give it after a migration that rebuilt the table of users.
\*   Upgrade       : folders_in_use in migration 0271.
\*   Scan(u)       : folder_of in nextcloud/folders.py: the recorded folder, else
\*                   the first of the name, name~id and so on that has no record,
\*                   no file row and nothing on disk.
\*   RemoveFolder  : somebody removes a folder from the disk.
\* A file is its downloader (src), who indexed it first (by, the account id in
\* File.hash, which no rename, delete or later scan changes), who had indexed
\* a file in that folder before it (after, from the dates of the photos; only kept
\* for the files of the scanner), and whether that was before the second account
\* was created (old, from the dates of the photos and of the account).
\* Migration = "rule" is the code. The mutations: "none" keeps the folder of the
\* name for everyone, as 1.7.0; "holds" gives it to every account that indexed a
\* file there; "refuse" only to an account that indexed every file there;
\* "scanned" counts every file of the scanner as read by its library scan, and
\* "undated" every one while it has no Nextcloud settings; "own" looks at the
\* folder of the current name alone, and "holder" gives a renamed account any
\* folder it indexed, whoever else has photos there; "ageless" does not compare the
\* dates with the one of the account, and "scans" gives a renamed account nothing as
\* soon as its own library holds the downloads, also when nobody else used them;
\* "pending" gives the scanner a folder of files it alone indexed, also while another
\* account that has Nextcloud settings or the name of the folder did not import yet.
\* After the upgrade only the downloader of a file counts, the rest is forgotten.
\* Memory = "record" is the code; "disk" looks at the disk alone and forgets the
\* record with the account.
EXTENDS Naturals, FiniteSets

CONSTANTS Migration, Memory, Second, Ids

Users == {"first", "second", "admin"}
None == "none"
Plain(n) == <<n, None>>
Former == {"anna", "annette", "bob"}
Folders == {Plain(n) : n \in Former \cup {"admin"}} \cup {<<"admin", "admin">>}
           \cup {<<n, u>> : n \in Former, u \in {"first", "second"}}
NoFolder == Plain(None)

VARIABLES phase, name, files, disk, scanner, scanning, read, connected, pending,
          record, had, stolen
vars == <<phase, name, files, disk, scanner, scanning, read, connected, pending,
          record, had, stolen>>

Init ==
  /\ phase = "old"
  /\ name = [u \in Users |-> CASE u = "first" -> "anna" [] u = "admin" -> "admin"
                               [] OTHER -> Second]
  /\ files = [f \in Folders |-> {}]
  /\ disk = {}
  /\ scanner \in {"first", "admin"}
  /\ scanning = TRUE
  /\ read = {}
  /\ connected = FALSE
  /\ pending = {}
  /\ record = [f \in Folders |-> None]
  /\ had = [u \in Users |-> NoFolder]
  /\ stolen = FALSE

Id(u) == IF Ids = "reused" /\ u = "second" THEN "first" ELSE u

Rows(u, f) == \E x \in files[f] : x.by = Id(u)

Before(f, i) ==
  IF i = scanner THEN {x.src : x \in {y \in files[f] : y.by = Id(y.src)}} \ {i} ELSE {}

Downloaded(f, u, i) ==
  IF \E x \in files[f] : x.src = u /\ x.by = Id(i) THEN {}
  ELSE {[src |-> u, by |-> Id(i), after |-> Before(f, i), old |-> FALSE]}

OldScan(u, i) ==
  /\ phase = "old"
  /\ name[u] # None
  /\ i = u \/ (i = scanner /\ scanning)
  /\ LET f == Plain(name[u])
     IN /\ files' = [files EXCEPT ![f] = @ \cup Downloaded(f, u, i)]
        /\ disk' = disk \cup {f}
  /\ connected' = (connected \/ u = scanner)
  /\ pending' = pending \ {u}
  /\ UNCHANGED <<phase, name, scanner, scanning, read, record, had, stolen>>

Download(u) ==
  /\ phase = "old"
  /\ name[u] # None
  /\ u # scanner
  /\ scanning
  /\ files[Plain(name[u])] = {}
  /\ \A f \in Folders : \A x \in files[f] : x.src # u
  /\ files' = [files EXCEPT ![Plain(name[u])] = Downloaded(Plain(name[u]), u, scanner)]
  /\ disk' = disk \cup {Plain(name[u])}
  /\ pending' = pending \cup {u}
  /\ UNCHANGED <<phase, name, scanner, scanning, read, connected, record, had, stolen>>

LibraryScan(f) ==
  /\ phase = "old"
  /\ scanning
  /\ files[f] # {}
  /\ read' = read \cup {f}
  /\ UNCHANGED <<phase, name, files, disk, scanner, scanning, connected, pending,
                 record, had, stolen>>

StopScanning ==
  /\ phase = "old"
  /\ scanning
  /\ pending = {}
  /\ scanning' = FALSE
  /\ UNCHANGED <<phase, name, files, disk, scanner, read, connected, pending, record,
                 had, stolen>>

Disconnect ==
  /\ phase = "old"
  /\ connected
  /\ connected' = FALSE
  /\ UNCHANGED <<phase, name, files, disk, scanner, scanning, read, pending, record,
                 had, stolen>>

Free(n) == \A u \in Users : name[u] # n

Rename(u) ==
  /\ \/ u = "first" /\ name[u] = "anna" /\ name' = [name EXCEPT ![u] = "annette"]
     \/ u = "second" /\ name[u] = "bob" /\ Free("anna")
        /\ name' = [name EXCEPT ![u] = "anna"]
  /\ UNCHANGED <<phase, files, disk, scanner, scanning, read, connected, pending,
                 record, had, stolen>>

Delete ==
  /\ name["first"] # None
  /\ "first" \notin pending
  /\ name' = [name EXCEPT !["first"] = None]
  /\ scanning' = (scanning /\ scanner # "first")
  /\ record' = IF Memory = "record" THEN record
               ELSE [f \in Folders |-> IF record[f] = "first" THEN None ELSE record[f]]
  /\ UNCHANGED <<phase, files, disk, scanner, read, connected, pending, had, stolen>>

Create ==
  /\ name["second"] = None
  /\ Free("anna")
  /\ Ids = "reused" => name["first"] = None
  /\ name' = [name EXCEPT !["second"] = "anna"]
  /\ files' = [f \in Folders |-> {[x EXCEPT !.old = TRUE] : x \in files[f]}]
  /\ UNCHANGED <<phase, disk, scanner, scanning, read, connected, pending, record, had,
                 stolen>>

ReadByALibraryScan(u, x) ==
  /\ scanning
  /\ x.by = Id(scanner)
  /\ Migration = "scanned" \/ ~connected
  /\ Migration \in {"scanned", "undated"} \/ u \in x.after

UsedBefore(u, f) ==
  /\ Migration # "ageless"
  /\ u = "second"
  /\ \E x \in files[f] : x.old

OnlyTheirs(u, f) ==
  CASE Migration = "none" -> TRUE
    [] Migration = "holds" -> Rows(u, f)
    [] Migration = "refuse" -> Rows(u, f) /\ \A x \in files[f] : x.by = Id(u)
    [] OTHER -> /\ Rows(u, f)
                /\ ~UsedBefore(u, f)
                /\ \A x \in files[f] : x.by = Id(u) \/ ReadByALibraryScan(u, x)

Indexer(x) == IF x.by = Id(x.src) THEN x.src ELSE scanner

Holders(f) ==
  (UNION {{x.src, Indexer(x)} \ (pending \ {scanner}) : x \in files[f]})
    \cup (IF f \in read THEN {scanner} ELSE {})

Alone(u) ==
  \A f \in Folders : Holders(f) \subseteq {u} /\ \A x \in files[f] : x.by = Id(u)

NobodyElse(u, f) ==
  /\ Alone(u)
  /\ Migration = "pending" \/ (pending = {} /\ \A v \in Users \ {u} : Plain(name[v]) # f)

ReadByOthers(u, f) ==
  Holders(f) \subseteq ({u} \cup (IF scanning THEN {scanner} ELSE {}))

ByName(u) == name[u] # None /\ OnlyTheirs(u, Plain(name[u]))

Renamed(u, f) ==
  /\ Migration \notin {"none", "own"}
  /\ name[u] # None
  /\ ~Rows(u, Plain(name[u]))
  /\ ~(scanning /\ u = scanner) \/ (Migration # "scans" /\ NobodyElse(u, f))
  /\ u = scanner => connected
  /\ Migration = "holder" \/ ReadByOthers(u, f)
  /\ OnlyTheirs(u, f)

Kept(f) ==
  IF \E u \in Users : ByName(u) /\ Plain(name[u]) = f
  THEN {u \in Users : ByName(u) /\ Plain(name[u]) = f}
  ELSE {u \in Users : Renamed(u, f)}

OnlyOf(u) == [src |-> u, by |-> u, after |-> {}, old |-> FALSE]

Upgrade ==
  /\ phase = "old"
  /\ phase' = "new"
  /\ record' = [f \in Folders |->
                  IF Kept(f) = {} THEN None ELSE CHOOSE u \in Kept(f) : TRUE]
  /\ had' = [u \in Users |-> IF \E f \in Folders : record'[f] = u
                               THEN CHOOSE f \in Folders : record'[f] = u ELSE NoFolder]
  /\ files' = [f \in Folders |-> {OnlyOf(x.src) : x \in files[f]}]
  /\ scanner' = "admin" /\ scanning' = FALSE /\ read' = {} /\ connected' = FALSE
  /\ pending' = {}
  /\ UNCHANGED <<name, disk, stolen>>

Unused(f) ==
  /\ f \notin disk
  /\ record[f] = None
  /\ Memory = "record" => files[f] = {}

FolderOf(u) ==
  IF \E f \in Folders : record[f] = u THEN CHOOSE f \in Folders : record[f] = u
  ELSE IF Unused(Plain(name[u])) THEN Plain(name[u])
  ELSE <<name[u], u>>

Scan(u) ==
  /\ phase = "new"
  /\ name[u] # None
  /\ LET f == FolderOf(u)
     IN /\ record' = [record EXCEPT ![f] = u]
        /\ had' = [had EXCEPT ![u] = IF @ = NoFolder THEN f ELSE @]
        /\ stolen' = (stolen \/ \E x \in files[f] : x.src # u)
        /\ files' = [files EXCEPT ![f] = @ \cup {OnlyOf(u)}]
        /\ disk' = disk \cup {f}
  /\ UNCHANGED <<phase, name, scanner, scanning, read, connected, pending>>

RemoveFolder(f) ==
  /\ phase = "new"
  /\ f \in disk
  /\ disk' = disk \ {f}
  /\ UNCHANGED <<phase, name, files, scanner, scanning, read, connected, pending,
                 record, had, stolen>>

Next ==
  \/ Delete \/ Create \/ Upgrade \/ StopScanning \/ Disconnect
  \/ \E u \in Users : Scan(u) \/ Rename(u) \/ OldScan(u, u) \/ OldScan(u, scanner)
                        \/ Download(u)
  \/ \E f \in Folders : RemoveFolder(f) \/ LibraryScan(f)

Spec == Init /\ [][Next]_vars

NobodyReadsAnothersDownloads == ~stolen

Recorded(u) == {f \in Folders : record[f] = u}

AnAccountKeepsItsFolder ==
  \A u \in Users : name[u] # None /\ had[u] # NoFolder => Recorded(u) = {had[u]}

TheFolderInUse(u) ==
  IF Rows(u, Plain(name[u])) THEN {Plain(name[u])}
  ELSE IF u = scanner /\ ~connected THEN {}
  ELSE {f \in Folders : /\ Rows(u, f)
                        /\ f \in read => scanning
                        /\ (u = scanner /\ scanning) => NobodyElse(u, f)}

NobodyElseUsed(u, f) ==
  \A x \in files[f] :
    x.src = u /\ (x.by = Id(u) \/ (scanning /\ ~connected /\ u \in x.after))

UpgradeKeepsTheFolderInUse ==
  [][phase = "old" /\ phase' = "new" =>
       \A u \in Users : name[u] # None =>
         \A f \in TheFolderInUse(u) : NobodyElseUsed(u, f) => record'[f] = u]_vars
====
