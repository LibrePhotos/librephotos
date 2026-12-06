---- MODULE CopyFollowsFile ----
\* "The copy a recipient gets is of the photo's main file as the last scan read
\*  it, or newer; it is made once for each picture, and goes with the photo."
\* One photo with two files. Either can be its main file, and be replaced while
\* the image_hash stays; the first can be turned in place. Its copy without
\* metadata, and readers (apps/backend/api/sharing/copies.py).
\*   Ask(r)     : ensure_copy names the copy by content_tag (the main File row's
\*                hash) and serves one of that name as it is.
\*   Enter(r)   : under the copy lock of the photo (held by the other: a 503):
\*                a copy of that name, else the row is read (_source) and the
\*                copy is counted. An original that is offline has no new copy.
\*   Read(r)    : _make reads the file as it is by then.
\*   Place(r)   : os.replace; the copies of other names go (_remove_copies).
\*   Check(r)   : _source again: the copy goes when the row went or changed.
\*                Between Place and Check another reader may get it unturned.
\*   Change     : another file at the same path. Scan: the File row is re-keyed
\*                and the photo keeps its image_hash (a video, a similar picture).
\*   Switch     : SetMainFileView, stand_in_for_main_file, an image that takes
\*                the place of its RAW. The other file may be older than any copy.
\*   Turn, Adopt, Drop : a rotation is written into the file, committed as the
\*                photo's orientation, and delete_copies runs after the commit.
\*                The File row keeps its hash until a rescan. DropOnTurn =
\*                FALSE: the delete fails (a copy being streamed on Windows).
\*   Drift      : the mount gives the same file another time.
\*   Purge, DelCopies : the row goes, then the copies.
\*   Kill(r), Sweep : a process killed under the lock; the daily cleanup
\*                (remove_orphaned_copies). SweepStale: it removes every copy
\*                whose name is not the photo's current one; without it only
\*                the plain names of 1.7.0 while the photo is there.
\* Versions of a file are numbered; a copy is <<name, file, version read, time>>.
\* Name = "hash" is the code; "photo" the code up to 1.7.0 (every copy has the
\* plain name); "time" names it by the main file's time. TakeOver = TRUE renames
\* a copy of 1.7.0 that is newer than the main file instead of making one.
\* TagTurn = TRUE: the name carries the orientation (copy_tag); FALSE is the
\* code up to 1.7.0, where a turn kept the name.
EXTENDS Naturals, FiniteSets

CONSTANTS Name, Recheck, Tidy, DropOnTurn, CleanUp, TakeOver, TagTurn, SweepStale,
          R, MaxVersion, MaxSwitches, MaxDrift, MaxKills, Turns

VARIABLES file, time, known, main, switches, drift, turned, orientation, dropped,
          row, online, kills, copies, holder, pc, name, asked, source, got, floor,
          served, makes
photo == <<file, time, known, main, switches, drift, turned, orientation, dropped,
           row, online, kills>>
reader == <<holder, pc, name, asked, source, got, floor, served, makes>>
vars == <<photo, copies, reader>>

Files == {"a", "b"}
Plain == <<"plain", 0, 0>>
Nothing == <<"none", 0>>
Unread == <<"a", 0, 0>>

Init ==
  /\ file = [f \in Files |-> 1]
  /\ known = file
  /\ time = [f \in Files |-> 1]
  /\ main \in Files
  /\ switches = 0
  /\ drift = 0
  /\ turned = 0
  /\ orientation = 0
  /\ dropped = FALSE
  /\ row = "there"
  /\ online \in BOOLEAN
  /\ kills = 0
  /\ copies \in {{}} \cup {{<<Plain, f, 1, 1>>} : f \in Files}
  /\ holder = "none"
  /\ pc = [r \in R |-> "idle"]
  /\ name = [r \in R |-> Plain]
  /\ asked = [r \in R |-> "a"]
  /\ source = [r \in R |-> Unread]
  /\ got = [r \in R |-> <<0, 0>>]
  /\ floor = [r \in R |-> 0]
  /\ served = [r \in R |-> Nothing]
  /\ makes = 0

NameOf(f) == CASE Name = "hash" -> <<f, known[f], IF TagTurn THEN orientation ELSE 0>>
               [] Name = "time" -> <<f, time[f], 0>>
               [] OTHER -> Plain

Named(n) == {c \in copies : c[1] = n}

Oldest(f) ==
  IF f = "a" /\ dropped /\ holder = "none" /\ turned > known[f] THEN turned ELSE known[f]

Give(r, c) ==
  /\ served' = [served EXCEPT ![r] = <<c[2], c[3]>>]
  /\ pc' = [pc EXCEPT ![r] = "done"]

Ask(r) ==
  /\ pc[r] = "idle"
  /\ row = "there"
  /\ name' = [name EXCEPT ![r] = NameOf(main)]
  /\ asked' = [asked EXCEPT ![r] = main]
  /\ floor' = [floor EXCEPT ![r] = Oldest(main)]
  /\ IF Named(NameOf(main)) # {}
       THEN \E c \in Named(NameOf(main)) : Give(r, c)
       ELSE UNCHANGED served /\ pc' = [pc EXCEPT ![r] = "enter"]
  /\ UNCHANGED <<photo, copies, holder, source, got, makes>>

Old(r) == {c \in Named(Plain) : TakeOver /\ c[4] >= time[asked[r]]}

Refuse(r) ==
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<copies, holder, source, served, makes>>

Begin(r) ==
  /\ holder' = r
  /\ source' = [source EXCEPT ![r] = <<main, known[main], orientation>>]
  /\ makes' = makes + 1
  /\ pc' = [pc EXCEPT ![r] = "read"]
  /\ UNCHANGED <<copies, served>>

Enter(r) ==
  /\ pc[r] = "enter"
  /\ IF holder # "none" THEN Refuse(r)
     ELSE IF Named(name[r]) # {}
       THEN /\ \E c \in Named(name[r]) : Give(r, c)
            /\ UNCHANGED <<copies, holder, source, makes>>
     ELSE IF Old(r) # {}
       THEN /\ \E c \in Old(r) :
                 /\ Give(r, c)
                 /\ copies' = (copies \ {c}) \cup {<<name[r], c[2], c[3], c[4]>>}
            /\ UNCHANGED <<holder, source, makes>>
     ELSE IF ~online \/ row # "there" \/ main # asked[r] \/ NameOf(main) # name[r]
       THEN Refuse(r)
     ELSE Begin(r)
  /\ UNCHANGED <<photo, name, asked, got, floor>>

Read(r) ==
  /\ pc[r] = "read"
  /\ got' = [got EXCEPT ![r] = <<file[asked[r]], time[asked[r]]>>]
  /\ pc' = [pc EXCEPT ![r] = "place"]
  /\ UNCHANGED <<photo, copies, holder, name, asked, source, floor, served, makes>>

Place(r) ==
  /\ pc[r] = "place"
  /\ LET others == IF Tidy THEN {} ELSE {c \in copies : c[1] # name[r]}
     IN copies' = others \cup {<<name[r], asked[r], got[r][1], got[r][2]>>}
  /\ pc' = [pc EXCEPT ![r] = "check"]
  /\ UNCHANGED <<photo, holder, name, asked, source, got, floor, served, makes>>

Check(r) ==
  /\ pc[r] = "check"
  /\ LET kept == \/ ~Recheck
                 \/ row = "there" /\ source[r] = <<main, known[main], orientation>>
     IN /\ copies' = IF kept THEN copies ELSE copies \ Named(name[r])
        /\ served' = IF kept THEN [served EXCEPT ![r] = <<asked[r], got[r][1]>>]
                     ELSE served
  /\ holder' = "none"
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ source' = [source EXCEPT ![r] = Unread]
  /\ got' = [got EXCEPT ![r] = <<0, 0>>]
  /\ UNCHANGED <<photo, name, asked, floor, makes>>

Again(r) ==
  /\ pc[r] = "done"
  /\ pc' = [pc EXCEPT ![r] = "idle"]
  /\ served' = [served EXCEPT ![r] = Nothing]
  /\ name' = [name EXCEPT ![r] = Plain]
  /\ asked' = [asked EXCEPT ![r] = "a"]
  /\ floor' = [floor EXCEPT ![r] = 0]
  /\ UNCHANGED <<photo, copies, holder, source, got, makes>>

Kill(r) ==
  /\ kills < MaxKills
  /\ holder = r
  /\ kills' = kills + 1
  /\ holder' = "none"
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<file, time, known, main, switches, drift, turned, orientation,
                 dropped, row, online, copies, name, asked, source, got, floor,
                 served, makes>>

Change(f) ==
  /\ file[f] < MaxVersion
  /\ online
  /\ file' = [file EXCEPT ![f] = @ + 1]
  /\ time' = [time EXCEPT ![f] = @ + 1]
  /\ UNCHANGED <<known, main, switches, drift, turned, orientation, dropped, row,
                 online, kills, copies, reader>>

Scan(f) ==
  /\ online
  /\ known[f] # file[f]
  /\ known' = [known EXCEPT ![f] = file[f]]
  /\ UNCHANGED <<file, time, main, switches, drift, turned, orientation, dropped,
                 row, online, kills, copies, reader>>

Switch ==
  /\ switches < MaxSwitches
  /\ switches' = switches + 1
  /\ main' = IF main = "a" THEN "b" ELSE "a"
  /\ UNCHANGED <<file, time, known, drift, turned, orientation, dropped, row,
                 online, kills, copies, reader>>

Turn ==
  /\ Turns
  /\ turned = 0
  /\ online
  /\ file["a"] < MaxVersion
  /\ file' = [file EXCEPT !["a"] = @ + 1]
  /\ time' = [time EXCEPT !["a"] = @ + 1]
  /\ turned' = file["a"] + 1
  /\ UNCHANGED <<known, main, switches, drift, orientation, dropped, row, online,
                 kills, copies, reader>>

Adopt ==
  /\ turned # 0
  /\ orientation = 0
  /\ orientation' = 1
  /\ UNCHANGED <<file, time, known, main, switches, drift, turned, dropped, row,
                 online, kills, copies, reader>>

Drop ==
  /\ orientation = 1
  /\ ~dropped
  /\ dropped' = TRUE
  /\ copies' = IF DropOnTurn THEN {} ELSE copies
  /\ UNCHANGED <<file, time, known, main, switches, drift, turned, orientation,
                 row, online, kills, reader>>

Drift ==
  /\ drift < MaxDrift
  /\ drift' = drift + 1
  /\ time' = [f \in Files |-> time[f] + 1]
  /\ UNCHANGED <<file, known, main, switches, turned, orientation, dropped, row,
                 online, kills, copies, reader>>

Mount ==
  /\ online' = ~online
  /\ UNCHANGED <<file, time, known, main, switches, drift, turned, orientation,
                 dropped, row, kills, copies, reader>>

Purge ==
  /\ row = "there"
  /\ row' = "gone"
  /\ UNCHANGED <<file, time, known, main, switches, drift, turned, orientation,
                 dropped, online, kills, copies, reader>>

DelCopies ==
  /\ row = "gone"
  /\ row' = "cleared"
  /\ copies' = {}
  /\ UNCHANGED <<file, time, known, main, switches, drift, turned, orientation,
                 dropped, online, kills, reader>>

Sweep ==
  /\ CleanUp
  /\ holder = "none"
  /\ LET stale == IF SweepStale THEN {c \in copies : c[1] # NameOf(main)}
                  ELSE Named(Plain)
         gone == IF row = "there" THEN stale ELSE copies
     IN gone # {} /\ copies' = copies \ gone
  /\ UNCHANGED <<photo, reader>>

Serve(r) == Ask(r) \/ Enter(r) \/ Read(r) \/ Place(r) \/ Check(r)

Next ==
  \/ Switch \/ Turn \/ Adopt \/ Drop \/ Drift \/ Mount \/ Purge \/ DelCopies \/ Sweep
  \/ \E f \in Files : Change(f) \/ Scan(f)
  \/ \E r \in R : Serve(r) \/ Again(r) \/ Kill(r)

Spec == Init /\ [][Next]_vars
        /\ WF_vars(DelCopies) /\ WF_vars(Sweep)
        /\ \A r \in R : WF_vars(Serve(r))

TypeOK == main \in Files /\ holder \in R \cup {"none"}

ServesTheFile ==
  \A r \in R : served[r] # Nothing =>
                 served[r][1] = asked[r] /\ served[r][2] >= floor[r]

Quiet == holder = "none"

NothingLeftOfAPurgedPhoto == Quiet /\ row = "cleared" /\ kills = 0 => copies = {}

OneCopyAPhoto == Quiet => Cardinality(copies) <= 1

Pictures == file["a"] + file["b"] + switches + (IF turned # 0 THEN 1 ELSE 0)

MadeOnceAPicture == makes <= Pictures

LeftoversGo == <>[](row # "there" => copies = {})

NoStaleCopy == <>[](row = "there" /\ Quiet => \A c \in copies : c[1] = NameOf(main))
====
