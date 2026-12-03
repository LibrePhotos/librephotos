---- MODULE CopyFollowsFile ----
\* "The copy a recipient gets is of the photo's file as the last scan read it,
\*  or newer; it is made once for each picture, and goes with the photo."
\* One photo whose file is replaced, or turned in place, while its image_hash
\* stays; its copy without metadata; readers (apps/backend/api/sharing/copies.py).
\*   Ask(r)     : ensure_copy names the copy by content_tag (the File row's hash)
\*                and serves one of that name as it is.
\*   Enter(r)   : under the copy lock of the photo (held by the other: a 503):
\*                a copy of the plain name, as 1.7.0 named them all, is taken
\*                over when it is newer than the file, and served as it is while
\*                the original is offline; else the row is read (_source) and the
\*                copy is counted.
\*   Read(r)    : _make reads the file as it is by then.
\*   Place(r)   : os.replace, dated from before the read; the copies of other
\*                names go (_remove_copies).
\*   Check(r)   : _source again: the copy goes when the row went or changed.
\*                Between Place and Check another reader may get it unturned.
\*   Change     : another file at the same path. Scan: the File row is re-keyed
\*                and the photo keeps its image_hash (a video, a similar picture).
\*   Turn, Adopt, Drop : a rotation is written into the file, committed as the
\*                photo's orientation, and delete_copies runs after the commit.
\*                The File row keeps its hash until a rescan.
\*   Drift      : the mount gives the same file another time.
\*   Purge, DelCopies : the row goes, then the copies.
\*   Kill(r), Sweep : a process killed under the lock; the daily cleanup
\*                (remove_orphaned_copies).
\* Versions of the file are numbered; a copy is <<name, version read, time>>.
\* Name = "hash" is the code; "photo" the code up to 1.7.0 (every copy has the
\* plain name); "time" names it by the file's time.
EXTENDS Naturals, FiniteSets

CONSTANTS Name, Recheck, Tidy, StampFirst, DropOnTurn, CleanUp,
          R, MaxVersion, MaxDrift, MaxKills, Turns

VARIABLES file, time, drift, known, turned, orientation, dropped, row, online,
          copies, holder, pc, name, source, got, floor, served, makes, kills
vars == <<file, time, drift, known, turned, orientation, dropped, row, online,
          copies, holder, pc, name, source, got, floor, served, makes, kills>>
disk == <<file, time, drift, known, turned, orientation, dropped, row, online, kills>>
reader == <<holder, pc, name, source, got, floor, served, makes>>

Plain == 1

Init ==
  /\ file \in {1, 2}
  /\ known = file
  /\ time = file
  /\ drift = 0
  /\ turned = 0
  /\ orientation = 0
  /\ dropped = FALSE
  /\ row = "there"
  /\ online \in BOOLEAN
  /\ copies \in {{}, {<<Plain, file, file>>}, {<<Plain, 1, 1>>}}
  /\ holder = "none"
  /\ pc = [r \in R |-> "idle"]
  /\ name = [r \in R |-> 0]
  /\ source = [r \in R |-> <<0, 0>>]
  /\ got = [r \in R |-> <<0, 0>>]
  /\ floor = [r \in R |-> 0]
  /\ served = [r \in R |-> 0]
  /\ makes = 0
  /\ kills = 0

NameNow == CASE Name = "hash" -> known [] Name = "time" -> time [] OTHER -> Plain

Named(n) == {c \in copies : c[1] = n}

Oldest == IF dropped /\ holder = "none" /\ turned > known THEN turned ELSE known

Ask(r) ==
  /\ pc[r] = "idle"
  /\ row = "there"
  /\ name' = [name EXCEPT ![r] = NameNow]
  /\ floor' = [floor EXCEPT ![r] = Oldest]
  /\ IF Named(NameNow) # {}
       THEN \E c \in Named(NameNow) :
              served' = [served EXCEPT ![r] = c[2]] /\ pc' = [pc EXCEPT ![r] = "done"]
       ELSE UNCHANGED served /\ pc' = [pc EXCEPT ![r] = "enter"]
  /\ UNCHANGED <<disk, copies, holder, source, got, makes>>

Newer(c) == c[3] >= time

TakeOver(r, c) ==
  /\ copies' = (copies \ {c}) \cup {<<name[r], c[2], c[3]>>}
  /\ served' = [served EXCEPT ![r] = c[2]]
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<holder, source, floor, makes>>

ServeOffline(r, c) ==
  /\ served' = [served EXCEPT ![r] = c[2]]
  /\ floor' = [floor EXCEPT ![r] = 0]
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<copies, holder, source, makes>>

Refuse(r) ==
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<copies, holder, source, floor, served, makes>>

Begin(r) ==
  /\ holder' = r
  /\ source' = [source EXCEPT ![r] = <<known, orientation>>]
  /\ makes' = makes + 1
  /\ pc' = [pc EXCEPT ![r] = "read"]
  /\ UNCHANGED <<copies, floor, served>>

Enter(r) ==
  /\ pc[r] = "enter"
  /\ IF holder # "none" THEN Refuse(r)
     ELSE IF Named(name[r]) # {}
       THEN \E c \in Named(name[r]) : TakeOver(r, c)
     ELSE IF Named(Plain) # {} /\ ~online
       THEN \E c \in Named(Plain) : ServeOffline(r, c)
     ELSE IF \E c \in Named(Plain) : Newer(c)
       THEN \E c \in Named(Plain) : Newer(c) /\ TakeOver(r, c)
     ELSE IF ~online \/ row # "there" \/ NameNow # name[r]
       THEN Refuse(r)
     ELSE Begin(r)
  /\ UNCHANGED <<disk, name, got>>

Read(r) ==
  /\ pc[r] = "read"
  /\ got' = [got EXCEPT ![r] = <<file, time>>]
  /\ pc' = [pc EXCEPT ![r] = "place"]
  /\ UNCHANGED <<disk, copies, holder, name, source, floor, served, makes>>

Place(r) ==
  /\ pc[r] = "place"
  /\ LET at == IF StampFirst THEN got[r][2] ELSE time
         others == IF Tidy THEN {} ELSE {c \in copies : c[1] # name[r]}
     IN copies' = others \cup {<<name[r], got[r][1], at>>}
  /\ pc' = [pc EXCEPT ![r] = "check"]
  /\ UNCHANGED <<disk, holder, name, source, got, floor, served, makes>>

Check(r) ==
  /\ pc[r] = "check"
  /\ LET kept == \/ ~Recheck
                 \/ row = "there" /\ source[r] = <<known, orientation>>
     IN /\ copies' = IF kept THEN copies ELSE copies \ Named(name[r])
        /\ served' = IF kept THEN [served EXCEPT ![r] = got[r][1]] ELSE served
  /\ holder' = "none"
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<disk, name, source, got, floor, makes>>

Again(r) ==
  /\ pc[r] = "done"
  /\ pc' = [pc EXCEPT ![r] = "idle"]
  /\ served' = [served EXCEPT ![r] = 0]
  /\ UNCHANGED <<disk, copies, holder, name, source, got, floor, makes>>

Kill(r) ==
  /\ kills < MaxKills
  /\ holder = r
  /\ kills' = kills + 1
  /\ holder' = "none"
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<file, time, drift, known, turned, orientation, dropped, row,
                 online, copies, name, source, got, floor, served, makes>>

Change ==
  /\ file < MaxVersion
  /\ online
  /\ file' = file + 1
  /\ time' = time + 1
  /\ UNCHANGED <<drift, known, turned, orientation, dropped, row, online, kills,
                 copies, reader>>

Scan ==
  /\ online
  /\ known # file
  /\ known' = file
  /\ UNCHANGED <<file, time, drift, turned, orientation, dropped, row, online,
                 kills, copies, reader>>

Turn ==
  /\ Turns
  /\ turned = 0
  /\ online
  /\ file < MaxVersion
  /\ file' = file + 1
  /\ time' = time + 1
  /\ turned' = file + 1
  /\ UNCHANGED <<drift, known, orientation, dropped, row, online, kills, copies,
                 reader>>

Adopt ==
  /\ turned # 0
  /\ orientation = 0
  /\ orientation' = 1
  /\ UNCHANGED <<file, time, drift, known, turned, dropped, row, online, kills,
                 copies, reader>>

Drop ==
  /\ orientation = 1
  /\ ~dropped
  /\ dropped' = TRUE
  /\ copies' = IF DropOnTurn THEN {} ELSE copies
  /\ UNCHANGED <<file, time, drift, known, turned, orientation, row, online,
                 kills, reader>>

Drift ==
  /\ drift < MaxDrift
  /\ drift' = drift + 1
  /\ time' = time + 1
  /\ UNCHANGED <<file, known, turned, orientation, dropped, row, online, kills,
                 copies, reader>>

Mount ==
  /\ online' = ~online
  /\ UNCHANGED <<file, time, drift, known, turned, orientation, dropped, row,
                 kills, copies, reader>>

Purge ==
  /\ row = "there"
  /\ row' = "gone"
  /\ UNCHANGED <<file, time, drift, known, turned, orientation, dropped, online,
                 kills, copies, reader>>

DelCopies ==
  /\ row = "gone"
  /\ row' = "cleared"
  /\ copies' = {}
  /\ UNCHANGED <<file, time, drift, known, turned, orientation, dropped, online,
                 kills, reader>>

Sweep ==
  /\ CleanUp
  /\ row # "there"
  /\ holder = "none"
  /\ copies # {}
  /\ copies' = {}
  /\ UNCHANGED <<disk, reader>>

Serve(r) == Ask(r) \/ Enter(r) \/ Read(r) \/ Place(r) \/ Check(r)

Next ==
  \/ Change \/ Scan \/ Turn \/ Adopt \/ Drop \/ Drift \/ Mount \/ Purge
  \/ DelCopies \/ Sweep
  \/ \E r \in R : Serve(r) \/ Again(r) \/ Kill(r)

Spec == Init /\ [][Next]_vars
        /\ WF_vars(DelCopies) /\ WF_vars(Sweep)
        /\ \A r \in R : WF_vars(Serve(r))

TypeOK == file \in 1..MaxVersion /\ holder \in R \cup {"none"}

ServesTheFile == \A r \in R : served[r] # 0 => served[r] >= floor[r]

Quiet == holder = "none"

NothingLeftOfAPurgedPhoto == Quiet /\ row = "cleared" /\ kills = 0 => copies = {}

OneCopyAPhoto == Quiet => Cardinality(copies) <= 1

Pictures == file + (IF turned # 0 THEN 1 ELSE 0)

MadeOnceAPicture == makes <= Pictures + 1

LeftoversGo == <>[](row # "there" => copies = {})
====
