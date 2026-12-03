------------------------------ MODULE AlbumEdits ------------------------------
(* One album on the server and one made offline, edited on the phone and on    *)
(* the web: the mirror, the outbox, the delta pull and the count check.        *)
(* Code: apps/mobile/src/mutations/actions.ts (mirror write and outbox row in  *)
(* one batch), apps/mobile/src/sync/outbox/replay.ts and executor.ts,          *)
(* packages/local-db/src/writers.ts upsertUserAlbumsSql (the page) with        *)
(* queries/album-edits.ts reapplyAlbumEditsSql, reset.ts clearMirror and       *)
(* clearEntity, apps/mobile/src/sync/integrity.ts checkIntegrity, and for a    *)
(* refused edit mutations/outbox.ts dropOutboxRow and sync/jobs/handlers.ts     *)
(* outbox_replay.                                                              *)
(* The worker runs one job at a time, so a send never falls between the fetch  *)
(* and the apply of a page. Edits on the phone and on the web may.             *)
EXTENDS Naturals, Sequences
CONSTANTS Reapply,      \* the code: a page puts the waiting edits back on top
          CountPending, \* the code: the count check allows for waiting edits
          KeepUnsent,   \* the code: a clear keeps an album made offline
          ChainReread,  \* the code: a run that had an edit refused reads the albums again itself
          AddSendsTitle,\* mutation: adding photos sends the title the phone knew
          MaxEdits, MaxWeb, MaxClears
VARIABLES server, mirror, ob, snap, pc, behind, webTitle, unsent, edits, webs, clears, falseDrift, job, owed
vars == <<server, mirror, ob, snap, pc, behind, webTitle, unsent, edits, webs, clears, falseDrift, job, owed>>

\* An album: does it exist, its title (0 is the first one), is the photo in it.
Gone == [there |-> FALSE, title |-> 0, photo |-> FALSE]
Albums == [there : BOOLEAN, title : 0..2, photo : BOOLEAN]
Kinds == {"rename", "add", "remove", "delete", "create"}

TypeOK ==
  /\ server \in Albums /\ mirror \in Albums /\ snap \in Albums
  /\ \A i \in 1..Len(ob) : ob[i].kind \in Kinds /\ ob[i].title \in 0..2
  /\ pc \in {"idle", "apply", "count"} /\ behind \in BOOLEAN /\ webTitle \in 0..2
  /\ unsent \in {"none", "made", "sent"}
  /\ edits \in 0..MaxEdits /\ webs \in 0..MaxWeb /\ clears \in 0..MaxClears
  /\ falseDrift \in BOOLEAN /\ job \in BOOLEAN /\ owed \in BOOLEAN

Start == [there |-> TRUE, title |-> 0, photo |-> FALSE]
Init ==
  /\ server = Start /\ mirror = Start /\ ob = <<>> /\ snap = Gone /\ pc = "idle"
  /\ behind = FALSE /\ webTitle = 0 /\ unsent = "none"
  /\ edits = 0 /\ webs = 0 /\ clears = 0 /\ falseDrift = FALSE
  /\ job = FALSE /\ owed = FALSE

Has(k) == \E i \in 1..Len(ob) : ob[i].kind = k
LastOf(ks) == LET S == {i \in 1..Len(ob) : ob[i].kind \in ks}
              IN ob[CHOOSE i \in S : \A j \in S : j <= i]

\* reapplyAlbumEditsSql over an album the page wrote.
Overlay(a) ==
  IF Has("delete") THEN Gone
  ELSE IF ~a.there THEN Gone
  ELSE [there |-> TRUE,
        title |-> IF Has("rename") THEN LastOf({"rename"}).title ELSE a.title,
        photo |-> IF Has("add") \/ Has("remove") THEN LastOf({"add", "remove"}).kind = "add" ELSE a.photo]

Edit(k, title, next) ==
  /\ edits < MaxEdits /\ edits' = edits + 1
  /\ mirror' = next /\ ob' = Append(ob, [kind |-> k, title |-> title])
  /\ UNCHANGED <<server, snap, pc, behind, webTitle, unsent, webs, clears, falseDrift, job, owed>>

PhoneEdit ==
  /\ mirror.there
  /\ \/ Edit("rename", 2, [mirror EXCEPT !.title = 2])
     \/ Edit("add", mirror.title, [mirror EXCEPT !.photo = TRUE])
     \/ Edit("remove", 0, [mirror EXCEPT !.photo = FALSE])
     \/ Edit("delete", 0, Gone)

\* createAlbum: the phone gives the album a negative id until the server has it.
PhoneCreate ==
  /\ unsent = "none" /\ edits < MaxEdits /\ edits' = edits + 1
  /\ unsent' = "made" /\ ob' = Append(ob, [kind |-> "create", title |-> 0])
  /\ UNCHANGED <<server, mirror, snap, pc, behind, webTitle, webs, clears, falseDrift, job, owed>>

WebRename ==
  /\ webs < MaxWeb /\ server.there /\ webs' = webs + 1
  /\ server' = [server EXCEPT !.title = 1] /\ webTitle' = 1 /\ behind' = TRUE
  /\ UNCHANGED <<mirror, ob, snap, pc, unsent, edits, clears, falseDrift, job, owed>>

\* drainOutbox: the first row arrives, or the network fails and it stays.
Send ==
  /\ pc = "idle" /\ ob # <<>> /\ ob' = Tail(ob)
  /\ LET e == Head(ob) IN
       /\ IF e.kind = "create" \/ ~server.there THEN UNCHANGED <<server, webTitle>>
          ELSE CASE e.kind = "rename" -> server' = [server EXCEPT !.title = 2] /\ webTitle' = 2
                 [] e.kind = "add" -> /\ server' = [server EXCEPT !.photo = TRUE,
                                                     !.title = IF AddSendsTitle THEN e.title ELSE @]
                                      /\ UNCHANGED webTitle
                 [] e.kind = "remove" -> server' = [server EXCEPT !.photo = FALSE] /\ UNCHANGED webTitle
                 [] OTHER -> server' = Gone /\ UNCHANGED webTitle
       /\ unsent' = IF e.kind = "create" /\ unsent = "made" THEN "sent" ELSE unsent
       /\ behind' = TRUE
  /\ UNCHANGED <<mirror, snap, pc, edits, webs, clears, falseDrift, job, owed>>

\* drainOutbox: the server refuses the first row. dropOutboxRow deletes it and
\* schedules a reseed, and the run may queue the remote_delta that reads it.
\* Until that page is applied the screen still owes the user the server's album.
Refuse ==
  /\ pc = "idle" /\ ob # <<>> /\ ob' = Tail(ob)
  /\ unsent' = IF Head(ob).kind = "create" THEN "none" ELSE unsent
  /\ behind' = TRUE /\ job' = (job \/ ChainReread) /\ owed' = TRUE
  /\ UNCHANGED <<server, mirror, snap, pc, webTitle, edits, webs, clears, falseDrift>>

\* A full sync, whenever the next one comes.
FullSync ==
  /\ pc = "idle" /\ behind /\ ~job /\ job' = TRUE
  /\ UNCHANGED <<server, mirror, ob, snap, pc, behind, webTitle, unsent, edits, webs, clears, falseDrift, owed>>

\* remote_delta: the page with every change since the cursor.
Fetch ==
  /\ pc = "idle" /\ job /\ job' = FALSE
  /\ snap' = server /\ behind' = FALSE /\ pc' = "apply"
  /\ UNCHANGED <<server, mirror, ob, webTitle, unsent, edits, webs, clears, falseDrift, owed>>

Apply ==
  /\ pc = "apply" /\ pc' = "idle"
  /\ mirror' = IF Reapply THEN Overlay(snap) ELSE snap
  /\ owed' = FALSE
  /\ UNCHANGED <<server, ob, snap, behind, webTitle, unsent, edits, webs, clears, falseDrift, job>>

\* integrity_check with nothing left to pull: the server has one row for the
\* album if it exists and one for the created album once that was sent.
B(x) == IF x THEN 1 ELSE 0
Count ==
  /\ pc = "idle" /\ ~behind
  /\ LET there == B(server.there) + B(unsent = "sent")
         least == B(mirror.there) + B(IF CountPending THEN unsent = "sent" ELSE unsent # "none")
         most  == least + B(CountPending /\ Has("delete"))
         drift == there < least \/ there > most
     IN /\ falseDrift' = (falseDrift \/ drift)
        /\ behind' = drift
  /\ UNCHANGED <<server, mirror, ob, snap, pc, webTitle, unsent, edits, webs, clears, job, owed>>

\* Repair sync, or a 410: the mirror is cleared and read again.
Clear ==
  /\ pc = "idle" /\ clears < MaxClears /\ clears' = clears + 1
  /\ mirror' = Gone /\ behind' = TRUE
  /\ unsent' = IF unsent = "made" /\ ~KeepUnsent THEN "none" ELSE unsent
  /\ UNCHANGED <<server, ob, snap, pc, webTitle, edits, webs, falseDrift, job, owed>>

Next == PhoneEdit \/ PhoneCreate \/ WebRename \/ Send \/ Refuse \/ FullSync \/ Fetch \/ Apply \/ Count \/ Clear
Spec == Init /\ [][Next]_vars

\* The phone shows every album edit that still waits to be sent.
WaitingEditsShown ==
  /\ Has("delete") => ~mirror.there
  /\ (mirror.there /\ Has("rename")) => mirror.title = LastOf({"rename"}).title
  /\ (mirror.there /\ (Has("add") \/ Has("remove")))
       => mirror.photo = (LastOf({"add", "remove"}).kind = "add")
  /\ Has("create") => unsent = "made"

\* With nothing left to pull, the count check never reads the albums again.
NoFalseDrift == ~falseDrift

\* Only a rename changes the title on the server.
TitleOnlyByRename == server.there => server.title = webTitle

\* An edit the server refused never stays on the screen until some later sync:
\* the job that takes it off is queued, or running.
RefusedEditsLeave == owed => (job \/ pc = "apply")

\* With nothing to send and nothing to pull, the phone shows the server.
Settled == (ob = <<>> /\ ~behind /\ pc = "idle") => mirror = server
===============================================================================
