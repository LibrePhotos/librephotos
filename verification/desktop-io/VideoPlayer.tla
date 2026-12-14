----------------------------- MODULE VideoPlayer -----------------------------
(* How a video of the stage or the slideshow is played
   (src/stage/useVideoPlayback.ts). state is what is shown: the video in the
   system's own player, the spinner, the video through ffmpeg, the message that
   asks for ffmpeg, or the message that nothing can play it.
   A look asks Rust for a usable ffmpeg; the answer is right for the moment in
   which Rust looks (Answer) and arrives later (Arrive). In the message, the
   button and a return to the window look again. The person can install or
   remove ffmpeg at any time. last is the answer of the youngest look.
   Promise: the older of two looks never replaces the younger one (LastLook),
   and the spinner always ends (Ends).
   Numbered: the code. FALSE: every answer that arrives is shown.              *)
EXTENDS Naturals

CONSTANTS MaxLook, Numbered

Looks == 1..MaxLook

VARIABLES state, looks, answer, arrived, installed

vars == <<state, looks, answer, arrived, installed>>

Init ==
  /\ state = "native" /\ looks = 0 /\ installed \in BOOLEAN
  /\ answer = [l \in Looks |-> "none"] /\ arrived = [l \in Looks |-> FALSE]

Change == installed' = ~installed /\ UNCHANGED <<state, looks, answer, arrived>>

NativeFails ==
  /\ state = "native" /\ looks < MaxLook
  /\ state' = "looking" /\ looks' = looks + 1
  /\ UNCHANGED <<answer, arrived, installed>>

TryAgain ==
  /\ state = "needs" /\ looks < MaxLook
  /\ state' = "looking" /\ looks' = looks + 1
  /\ UNCHANGED <<answer, arrived, installed>>

Return ==
  /\ state = "needs" /\ looks < MaxLook
  /\ looks' = looks + 1
  /\ UNCHANGED <<state, answer, arrived, installed>>

Answer(l) ==
  /\ l <= looks /\ answer[l] = "none"
  /\ answer' = [answer EXCEPT ![l] = IF installed THEN "converted" ELSE "needs"]
  /\ UNCHANGED <<state, looks, arrived, installed>>

Arrive(l) ==
  /\ answer[l] # "none" /\ ~arrived[l]
  /\ arrived' = [arrived EXCEPT ![l] = TRUE]
  /\ state' = IF Numbered /\ l # looks THEN state ELSE answer[l]
  /\ UNCHANGED <<looks, answer, installed>>

\* playConverted gives up, for example because ffmpeg was removed.
ConversionFails ==
  /\ state = "converted" /\ state' = "failed"
  /\ UNCHANGED <<looks, answer, arrived, installed>>

Next ==
  \/ Change \/ NativeFails \/ TryAgain \/ Return \/ ConversionFails
  \/ \E l \in Looks : Answer(l) \/ Arrive(l)

Spec ==
  Init /\ [][Next]_vars /\ \A l \in Looks : WF_vars(Answer(l)) /\ WF_vars(Arrive(l))

TypeOK ==
  /\ state \in {"native", "looking", "converted", "needs", "failed"}
  /\ looks \in 0..MaxLook /\ installed \in BOOLEAN
  /\ answer \in [Looks -> {"none", "converted", "needs"}]
  /\ arrived \in [Looks -> BOOLEAN]

LastLook ==
  (looks > 0 /\ arrived[looks]) =>
    (state = answer[looks] \/ (state = "failed" /\ answer[looks] = "converted"))

Ends == (state = "looking") ~> (state # "looking")
=============================================================================
