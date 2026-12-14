----------------------------- MODULE VideoPlayer -----------------------------
(* How a video of the stage or the slideshow is played
   (src/stage/useVideoPlayback.ts). state is what is shown: the video in the
   system's own player, the spinner, the video through ffmpeg, the message that
   asks for ffmpeg, or the message that nothing can play it.
   A look asks Rust for a usable ffmpeg; the answer is right for the moment in
   which Rust looks (Answer) and arrives later (Arrive). In the message, the
   button and a return to the window look again. The person can install or
   remove ffmpeg at any time. last is the answer of the youngest look.
   A conversion that fails is looked at and started once more, because WebKitGTK
   now and then fails at the start of a good one.
   Promise: the older of two looks never replaces the younger one (LastLook),
   the spinner always ends (Ends), and nothing starts a conversion for ever
   (GivesUp).
   Numbered: the code. FALSE: every answer that arrives is shown.
   OnceMore: the code. FALSE: every failed conversion is started again.        *)
EXTENDS Naturals

CONSTANTS MaxLook, Numbered, OnceMore

Looks == 1..MaxLook

VARIABLES state, looks, answer, arrived, installed, failures

vars == <<state, looks, answer, arrived, installed, failures>>

Init ==
  /\ state = "native" /\ looks = 0 /\ installed \in BOOLEAN
  /\ answer = [l \in Looks |-> "none"] /\ arrived = [l \in Looks |-> FALSE]
  /\ failures = 0

Change == installed' = ~installed /\ UNCHANGED <<state, looks, answer, arrived, failures>>

NativeFails ==
  /\ state = "native" /\ looks < MaxLook
  /\ state' = "looking" /\ looks' = looks + 1
  /\ UNCHANGED <<answer, arrived, installed, failures>>

TryAgain ==
  /\ state = "needs" /\ looks < MaxLook
  /\ state' = "looking" /\ looks' = looks + 1
  /\ UNCHANGED <<answer, arrived, installed, failures>>

Return ==
  /\ state = "needs" /\ looks < MaxLook
  /\ looks' = looks + 1
  /\ UNCHANGED <<state, answer, arrived, installed, failures>>

Answer(l) ==
  /\ l <= looks /\ answer[l] = "none"
  /\ answer' = [answer EXCEPT ![l] = IF installed THEN "converted" ELSE "needs"]
  /\ UNCHANGED <<state, looks, arrived, installed, failures>>

Arrive(l) ==
  /\ answer[l] # "none" /\ ~arrived[l]
  /\ arrived' = [arrived EXCEPT ![l] = TRUE]
  /\ state' = IF Numbered /\ l # looks THEN state ELSE answer[l]
  /\ UNCHANGED <<looks, answer, installed, failures>>

\* playConverted gives up, for example because ffmpeg was removed.
ConversionFails ==
  /\ state = "converted" /\ (looks < MaxLook \/ (OnceMore /\ failures > 0))
  /\ failures' = failures + 1
  /\ IF failures = 0 \/ ~OnceMore
     THEN state' = "looking" /\ looks' = looks + 1
     ELSE state' = "failed" /\ UNCHANGED looks
  /\ UNCHANGED <<answer, arrived, installed>>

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
  /\ failures \in Nat

GivesUp == failures <= 2

LastLook ==
  (looks > 0 /\ arrived[looks]) =>
    (state = answer[looks] \/ (state = "failed" /\ answer[looks] = "converted"))

Ends == (state = "looking") ~> (state # "looking")
=============================================================================
