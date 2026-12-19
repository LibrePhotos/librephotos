--------------------------- MODULE ConvertedVideo ---------------------------
(* A video the system cannot play, converted by the ffmpeg of the user
   (src/stage/convertedVideo.ts, src-tauri/src/ffmpeg/convert.rs, the routes
   /convert and /played in src-tauri/src/video_stream.rs).
   A turn is one request of the page: the first one from the start, one more for
   every seek outside of what is ready. Every turn has its own ffmpeg.
   line is the connection of a turn, ffmpeg its process, made what ffmpeg wrote
   into the connection, upto how far it may go, taken what the page read, told
   what the page reported, hand a piece that the page read but did not append
   yet, shown the turn the buffer of the video belongs to, opened whether WebKit
   opened the MediaSource, failed whether the page gave up and said so.
   Promise: the video never mixes pieces of two turns (OneTurnShown); ffmpeg is
   never further ahead of the page than Ahead, because WebKit itself reads a
   response into memory without end (Bounded); no ffmpeg outlives its request
   (NoLeftover); a turn the page stays with is read to its end (PlaysOn); the
   page either plays or gives up, also when WebKit never opens the source
   (Settles), and gives up only on a source that never opened (FailsUnopened).
   Guarded: the code. FALSE: a read that ends late appends without a check.
   Watched: the code. FALSE: the closed connection is noticed only by the next
   write, which a waiting ffmpeg never makes.
   Waits: the code. FALSE: ffmpeg writes as fast as it can.
   Tells: the code. FALSE: the report of the page is lost unnoticed.
   GivesUp: the code. FALSE: no deadline for the source to open, so a WebKit
   that never opens it leaves the spinner on the screen for good.               *)
EXTENDS Naturals

CONSTANTS MaxTurn, Length, Ahead, Guarded, Watched, Waits, Tells, GivesUp

Turns == 1..MaxTurn

VARIABLES turn, closed, line, ffmpeg, made, upto, taken, told, hand, shown, opened, failed

vars == <<turn, closed, line, ffmpeg, made, upto, taken, told, hand, shown, opened, failed>>

page == <<opened, failed>>

Init ==
  /\ turn = 1 /\ closed = FALSE
  /\ line = [t \in Turns |-> "none"]
  /\ ffmpeg = [t \in Turns |-> "none"]
  /\ made = [t \in Turns |-> 0] /\ upto = [t \in Turns |-> Ahead]
  /\ taken = [t \in Turns |-> 0] /\ told = [t \in Turns |-> 0]
  /\ hand = [t \in Turns |-> FALSE] /\ shown = 0
  /\ opened = FALSE /\ failed = FALSE

\* sourceopen: the buffer is added and the first request starts. WebKit may never do it.
Open ==
  /\ ~closed /\ ~opened /\ opened' = TRUE
  /\ line' = [line EXCEPT ![1] = "open"]
  /\ UNCHANGED <<turn, closed, ffmpeg, made, upto, taken, told, hand, shown, failed>>

\* The OPEN_MS timer: close, then onFailed, which starts the conversion once more.
GiveUp ==
  /\ GivesUp /\ ~closed /\ ~opened
  /\ closed' = TRUE /\ failed' = TRUE
  /\ UNCHANGED <<turn, line, ffmpeg, made, upto, taken, told, hand, shown, opened>>

\* A seek outside of what is ready: abort the request, empty the buffer, ask anew.
Seek ==
  /\ opened /\ ~closed /\ turn < MaxTurn
  /\ turn' = turn + 1
  /\ line' = [line EXCEPT ![turn] = "closed", ![turn + 1] = "open"]
  /\ shown' = 0
  /\ UNCHANGED <<closed, ffmpeg, made, upto, taken, told, hand>> /\ UNCHANGED page

\* Another video, or the window closes.
Close ==
  /\ ~closed /\ closed' = TRUE
  /\ line' = [line EXCEPT ![turn] = IF @ = "none" THEN "none" ELSE "closed"]
  /\ shown' = 0
  /\ UNCHANGED <<turn, ffmpeg, made, upto, taken, told, hand>> /\ UNCHANGED page

\* The server accepts the request, also when the page has left it already.
Start(t) ==
  /\ line[t] # "none" /\ ffmpeg[t] = "none"
  /\ ffmpeg' = [ffmpeg EXCEPT ![t] = "runs"]
  /\ UNCHANGED <<turn, closed, line, made, upto, taken, told, hand, shown>>

\* write_chunks: wait_to_send, then one piece; a write into a closed line ends it.
Write(t) ==
  /\ ffmpeg[t] = "runs" /\ made[t] < Length
  /\ Waits => made[t] < upto[t]
  /\ IF line[t] = "open"
       THEN made' = [made EXCEPT ![t] = @ + 1] /\ UNCHANGED ffmpeg
       ELSE ffmpeg' = [ffmpeg EXCEPT ![t] = "over"] /\ UNCHANGED made
  /\ UNCHANGED <<turn, closed, line, upto, taken, told, hand, shown>>

Finish(t) ==
  /\ ffmpeg[t] = "runs" /\ made[t] = Length
  /\ ffmpeg' = [ffmpeg EXCEPT ![t] = "over"]
  /\ UNCHANGED <<turn, closed, line, made, upto, taken, told, hand, shown>>

\* The thread that reads the connection: its end kills ffmpeg.
Watch(t) ==
  /\ Watched /\ ffmpeg[t] = "runs" /\ line[t] = "closed"
  /\ ffmpeg' = [ffmpeg EXCEPT ![t] = "over"]
  /\ UNCHANGED <<turn, closed, line, made, upto, taken, told, hand, shown>>

Read(t) ==
  /\ line[t] = "open" /\ ~hand[t] /\ taken[t] < made[t] /\ told[t] = taken[t]
  /\ taken' = [taken EXCEPT ![t] = @ + 1]
  /\ hand' = [hand EXCEPT ![t] = TRUE]
  /\ UNCHANGED <<turn, closed, line, ffmpeg, made, upto, told, shown>>

\* Append the piece, or drop it when the turn is over.
Append(t) ==
  /\ hand[t]
  /\ hand' = [hand EXCEPT ![t] = FALSE]
  /\ shown' = IF Guarded /\ (closed \/ t # turn) THEN shown ELSE t
  /\ UNCHANGED <<turn, closed, line, ffmpeg, made, upto, taken, told>>

\* /played, which the page waits for before it reads on.
Tell(t) ==
  /\ line[t] = "open" /\ ~hand[t] /\ told[t] < taken[t]
  /\ told' = [told EXCEPT ![t] = taken[t]]
  /\ upto' = IF Tells THEN [upto EXCEPT ![t] = taken[t] + Ahead] ELSE upto
  /\ UNCHANGED <<turn, closed, line, ffmpeg, made, taken, hand, shown>>

Step(t) ==
  /\ Start(t) \/ Write(t) \/ Finish(t) \/ Watch(t) \/ Read(t) \/ Append(t) \/ Tell(t)
  /\ UNCHANGED page

Next == Open \/ GiveUp \/ Seek \/ Close \/ \E t \in Turns : Step(t)

Spec == Init /\ [][Next]_vars /\ WF_vars(GiveUp) /\ \A t \in Turns : WF_vars(Step(t))

TypeOK ==
  /\ turn \in Turns /\ closed \in BOOLEAN /\ shown \in 0..MaxTurn
  /\ line \in [Turns -> {"none", "open", "closed"}]
  /\ ffmpeg \in [Turns -> {"none", "runs", "over"}]
  /\ made \in [Turns -> 0..Length] /\ taken \in [Turns -> 0..Length]
  /\ told \in [Turns -> 0..Length] /\ upto \in [Turns -> 0..(Length + Ahead)]
  /\ hand \in [Turns -> BOOLEAN]
  /\ opened \in BOOLEAN /\ failed \in BOOLEAN

OneTurnShown == shown \in {0, turn} /\ (closed => shown = 0)

Bounded == \A t \in Turns : made[t] <= taken[t] + Ahead

NoLeftover == \A t \in Turns : (line[t] = "closed") ~> (ffmpeg[t] = "over")

FailsUnopened == failed => ~opened

Settles == <>(opened \/ closed)

PlaysOn == \A t \in Turns : (line[t] = "open") ~> (taken[t] = Length \/ line[t] = "closed")
=============================================================================
