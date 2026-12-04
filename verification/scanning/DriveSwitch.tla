---- MODULE DriveSwitch ----
\* Promise (docs user-guide/library.md, "Photos on an external drive"):
\* when the drive with the photos comes back under another letter or name, the
\* library follows it with its albums, people and ratings. By itself only to
\* the drive it knows and only when there is one choice; a copy is at most
\* offered. Every library on the drive moves, or none.
\*
\* DriveWatch (api/directory_watcher/drive_watch.py) runs in the web server of
\* the desktop program. Look compares the connected drives with the ones it
\* saw; where no library is found at its place (places_here) it looks for the
\* photos on the other drives (find_drive) and either offers what it found or
\* goes on to switch_drive (api/photos/drive_switch.py), which changes every
\* stored path in one transaction (Move). Accept is the button. A job writes
\* paths below the folder it read when it started.
\*
\* Drives: "mine" has the photos; "clone" is a copy of it with the same serial
\* number; "backup" holds copies of all photos, "part" of most of them, "stick"
\* holds none. Mine is how many photos are still in their folders on "mine":
\* "some" after the person tidied up the folders on another computer.
\*
\* Rule "known": the code. "content": the first drive that has the photos is
\* taken without asking, also one with another or no identity. "first": of two
\* drives with the known identity one is taken.
\* KnownNeeds: how many photos have to be in their folders on the drive with
\* the known identity. PartIsACopy: a drive without all photos is offered as a
\* copy, and its identity is not remembered.
\* A look can fail, because a drive is not ready; RetriesFailed is whether it
\* is done again.
\*
\* Model assumptions: every swap of drives is noticed (the list of mounted
\* volumes changes, or a drive that gave no answer answers). A drive does not
\* change between the look and the transaction after it (milliseconds). A clone alone, without the drive it was
\* copied from, cannot be told from it.
EXTENDS Naturals, FiniteSets

CONSTANTS Places, Drives, Rule, InitKnown, MaxMoves, MaxScans, MaxQuits,
          ChecksJobs, ChecksFolders, OneTransaction, Retries, Mine, KnownNeeds,
          PartIsACopy, MaxFails, RetriesFailed

Users == {"anna", "ben"}

VARIABLES at, lib, paths, known, seen, busy, offers, switch, job, chosen,
          wrong, moves, scans, quits, fails

vars == <<at, lib, paths, known, seen, busy, offers, switch, job, chosen,
          wrong, moves, scans, quits, fails>>

Empty == [p \in Places |-> "none"]
NoSwitch == [from |-> "none", to |-> "none", who |-> {}]
Id(d) == CASE d \in {"mine", "clone"} -> "A" [] d = "backup" -> "B" [] d = "stick" -> "C"
              [] d = "part" -> "D" [] OTHER -> "none"

Has(d) == CASE d = "mine" -> Mine [] d \in {"clone", "backup"} -> "all"
            [] d = "part" -> "most" [] OTHER -> "none"
Enough(has, needed) ==
  CASE needed = "some" -> has # "none"
    [] needed = "most" -> has \in {"most", "all"}
    [] OTHER -> has = "all"

Start == "E"

TypeOK ==
  /\ at \in [Places -> Drives \cup {"none"}]
  /\ lib \in [Users -> Places \cup {"home"}]
  /\ paths \in [Users -> Places]
  /\ known \in {"unknown", "A", "B", "C", "D"}
  /\ seen \in [Places -> Drives \cup {"none"}]
  /\ busy \in BOOLEAN
  /\ offers \subseteq [place: Places, drive: Drives, copy: BOOLEAN]
  /\ switch \in [from: Places \cup {"none"}, to: Places \cup {"none"}, who: SUBSET Users]
  /\ job \in Places \cup {"none"}
  /\ chosen \in BOOLEAN
  /\ wrong \in BOOLEAN

Init ==
  /\ at = [Empty EXCEPT ![Start] = "mine"]
  /\ lib = [u \in Users |-> Start]
  /\ paths = lib
  /\ known = InitKnown
  /\ seen = Empty
  /\ busy = FALSE
  /\ offers = {}
  /\ switch = NoSwitch
  /\ job = "none"
  /\ chosen = FALSE
  /\ wrong = FALSE
  /\ moves = 0
  /\ scans = 0
  /\ quits = 0
  /\ fails = 0

OnDrive == {u \in Users : lib[u] # "home"}
Old == lib[CHOOSE u \in OnDrive : TRUE]
Holds(p) ==
  /\ at[p] # "none"
  /\ IF known = "unknown" THEN Has(at[p]) # "none" ELSE Id(at[p]) = known
Here == OnDrive = {} \/ Holds(Old)
Needs(d) == CASE known = "unknown" -> "most" [] Id(d) = known -> KnownNeeds [] OTHER -> "all"
Found == {p \in Places \ {Old} : Enough(Has(at[p]), Needs(at[p]))}
IsCopy(d) ==
  \/ known # "unknown" /\ Id(d) # known
  \/ known = "unknown" /\ Has(d) # "all" /\ PartIsACopy
Offer(p) == [place |-> p, drive |-> at[p], copy |-> IsCopy(at[p])]
Learned(d) == IF known = "unknown" /\ Has(d) # "all" /\ PartIsACopy THEN known ELSE Id(d)
Maybe == {p \in Found : known = "unknown" \/ Id(at[p]) = known}

Certain ==
  CASE Rule = "known" -> {p \in Maybe : Cardinality(Maybe) = 1 /\ known # "unknown"}
    [] Rule = "first" -> {p \in Maybe : known # "unknown"}
    [] OTHER -> Found

MustLook == at # seen \/ busy

Look ==
  /\ switch = NoSwitch
  /\ MustLook
  /\ seen' = at
  /\ busy' = FALSE
  /\ IF Here
     THEN /\ offers' = {}
          /\ known' = IF known = "unknown" /\ OnDrive # {} THEN Learned(at[Old]) ELSE known
          /\ UNCHANGED <<switch, wrong>>
     ELSE IF Certain # {}
     THEN \E p \in Certain :
            /\ switch' = [from |-> Old, to |-> p, who |-> OnDrive]
            /\ offers' = {}
            /\ wrong' = (wrong \/ Id(at[p]) # known \/ Cardinality(Maybe) > 1)
            /\ UNCHANGED known
     ELSE /\ offers' = {Offer(p) : p \in Found}
          /\ UNCHANGED <<known, switch, wrong>>
  /\ UNCHANGED <<at, lib, paths, job, chosen, moves, scans, quits, fails>>

FailedLook ==
  /\ switch = NoSwitch
  /\ MustLook
  /\ fails < MaxFails
  /\ fails' = fails + 1
  /\ seen' = at
  /\ busy' = RetriesFailed
  /\ offers' = {}
  /\ UNCHANGED <<at, lib, paths, known, switch, job, chosen, wrong, moves, scans, quits>>

Accept(p) ==
  /\ switch = NoSwitch
  /\ \E offer \in offers :
       /\ offer.place = p
       /\ Id(offer.drive) = Id(at[p])
       /\ offer.copy = IsCopy(at[p])
  /\ ~Here
  /\ p \in Found
  /\ switch' = [from |-> Old, to |-> p, who |-> OnDrive]
  /\ UNCHANGED <<at, lib, paths, known, seen, busy, offers, job, chosen, wrong, moves, scans, quits, fails>>

Refused ==
  \/ ChecksJobs /\ job # "none"
  \/ ChecksFolders /\ {u \in Users : lib[u] = switch.from} # switch.who

Move ==
  /\ switch # NoSwitch
  /\ IF Refused
     THEN /\ busy' = Retries
          /\ switch' = NoSwitch
          /\ UNCHANGED <<lib, paths, known, offers>>
     ELSE \E now \in SUBSET switch.who :
          /\ now # {}
          /\ OneTransaction => now = switch.who
          /\ lib' = [u \in Users |-> IF u \in now THEN switch.to ELSE lib[u]]
          /\ paths' = [u \in Users |-> IF u \in now THEN switch.to ELSE paths[u]]
          /\ known' = Learned(at[switch.to])
          /\ offers' = {}
          /\ switch' = IF now = switch.who THEN NoSwitch
                       ELSE [switch EXCEPT !.who = @ \ now]
          /\ UNCHANGED busy
  /\ UNCHANGED <<at, seen, job, chosen, wrong, moves, scans, quits, fails>>

Quit ==
  /\ quits < MaxQuits
  /\ quits' = quits + 1
  /\ switch' = NoSwitch
  /\ offers' = {}
  /\ busy' = FALSE
  /\ seen' = Empty
  /\ UNCHANGED <<at, lib, paths, known, job, chosen, wrong, moves, scans, fails>>

StartScan ==
  /\ scans < MaxScans
  /\ job = "none"
  /\ lib["anna"] # "home"
  /\ job' = lib["anna"]
  /\ scans' = scans + 1
  /\ UNCHANGED <<at, lib, paths, known, seen, busy, offers, switch, chosen, wrong, moves, quits, fails>>

EndScan ==
  /\ job # "none"
  /\ paths' = [paths EXCEPT !["anna"] = job]
  /\ job' = "none"
  /\ UNCHANGED <<at, lib, known, seen, busy, offers, switch, chosen, wrong, moves, scans, quits, fails>>

ChooseFolder ==
  /\ ~chosen
  /\ job = "none"
  /\ chosen' = TRUE
  /\ lib' = [lib EXCEPT !["anna"] = "home"]
  /\ UNCHANGED <<at, paths, known, seen, busy, offers, switch, job, wrong, moves, scans, quits, fails>>

Unplug(p) ==
  /\ switch = NoSwitch
  /\ moves < MaxMoves
  /\ at[p] # "none"
  /\ at' = [at EXCEPT ![p] = "none"]
  /\ moves' = moves + 1
  /\ UNCHANGED <<lib, paths, known, seen, busy, offers, switch, job, chosen, wrong, scans, quits, fails>>

PlugIn(p, d) ==
  /\ switch = NoSwitch
  /\ moves < MaxMoves
  /\ at[p] = "none"
  /\ \A q \in Places : at[q] # d
  /\ at' = [at EXCEPT ![p] = d]
  /\ moves' = moves + 1
  /\ UNCHANGED <<lib, paths, known, seen, busy, offers, switch, job, chosen, wrong, scans, quits, fails>>

Next ==
  \/ Look \/ FailedLook \/ Move \/ Quit \/ StartScan \/ EndScan \/ ChooseFolder
  \/ \E p \in Places : Accept(p) \/ Unplug(p) \/ \E d \in Drives : PlugIn(p, d)
  \/ UNCHANGED vars

Spec == Init /\ [][Next]_vars /\ WF_vars(Look) /\ WF_vars(Move) /\ WF_vars(EndScan)

\* By itself the library only goes to the drive it knows, and never picks
\* between two of them.
OnlyTheKnownDrive == ~wrong

\* Only a drive with all photos is offered as "Your photos are now on F:", and
\* only such a drive is remembered as the photo drive.
OnlyAllPhotos ==
  /\ \A offer \in offers : offer.copy \/ Has(offer.drive) = "all" \/ Id(offer.drive) = "A"
  /\ known \in {"unknown", "A"} \/ \E d \in Drives : Id(d) = known /\ Has(d) = "all"

\* Two libraries on one drive stay on one drive.
TogetherOrNone ==
  switch = NoSwitch => Cardinality({lib[u] : u \in OnDrive}) <= 1

\* The photos of a library are stored below its folder, so a scan finds them
\* and does not take them for new ones.
PathsFollow ==
  switch = NoSwitch /\ job = "none" => \A u \in OnDrive : paths[u] = lib[u]

\* A folder the user chose meanwhile stays chosen.
ChoiceKept == chosen => lib["anna"] = "home"

\* A drive that stays connected with the photos is used or offered.
Noticed ==
  <>[](Here \/ offers # {} \/ \A p \in Places \ {Old} :
         Has(at[p]) # "all" /\ (Has(at[p]) = "none" \/ Id(at[p]) # known))
====
