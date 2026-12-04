---- MODULE OriginalLoad ----
\* Promise (docs user-guide/viewing-photos.md "Zooming into the original"): what
\* the zoom label says about the original is the answer about the photo on
\* screen, of the last try.
\*
\* useOriginalImage (apps/frontend/src/components/lightbox): each try of a photo
\* loads an image (Show, Retry). An image only says that it failed, so the hook
\* asks the server why (Fail), and the answer comes later (Answer): the drive is
\* not connected, or something else. Meanwhile the user goes to another photo or
\* tries again, and plugs the drive in or out (Drive). With OnlyLatest an answer
\* counts only for the try it was asked for.
EXTENDS Naturals

CONSTANTS Tries, OnlyLatest

VARIABLES try, phase, status, about, drive, asked

vars == <<try, phase, status, about, drive, asked>>

Statuses == {"loading", "loaded", "failed", "driveaway"}

TypeOK ==
  /\ try \in 1..Tries
  /\ phase \in [1..Tries -> {"new", "loading", "asking", "over"}]
  /\ status \in Statuses
  /\ about \in 1..Tries
  /\ drive \in BOOLEAN
  /\ asked \in [1..Tries -> {"failed", "driveaway"}]

Init ==
  /\ try = 1
  /\ phase = [t \in 1..Tries |-> IF t = 1 THEN "loading" ELSE "new"]
  /\ status = "loading"
  /\ about = 1
  /\ drive \in BOOLEAN
  /\ asked = [t \in 1..Tries |-> "failed"]

\* Another photo, or Try again: the try before is abandoned, its question to
\* the server is not.
Next1 ==
  /\ try < Tries
  /\ try' = try + 1
  /\ phase' = [phase EXCEPT ![try + 1] = "loading",
                            ![try] = IF @ = "loading" THEN "over" ELSE @]
  /\ status' = "loading"
  /\ about' = try + 1
  /\ UNCHANGED <<drive, asked>>

Load ==
  /\ phase[try] = "loading"
  /\ drive
  /\ phase' = [phase EXCEPT ![try] = "over"]
  /\ status' = "loaded"
  /\ about' = try
  /\ UNCHANGED <<try, drive, asked>>

Fail ==
  /\ phase[try] = "loading"
  /\ phase' = [phase EXCEPT ![try] = "asking"]
  /\ asked' = [asked EXCEPT ![try] = IF drive THEN "failed" ELSE "driveaway"]
  /\ UNCHANGED <<try, status, about, drive>>

Answer(t) ==
  /\ phase[t] = "asking"
  /\ phase' = [phase EXCEPT ![t] = "over"]
  /\ IF OnlyLatest /\ t # try
     THEN UNCHANGED <<status, about>>
     ELSE status' = asked[t] /\ about' = t
  /\ UNCHANGED <<try, drive, asked>>

Drive == drive' = ~drive /\ UNCHANGED <<try, phase, status, about, asked>>

Next == Next1 \/ Load \/ Fail \/ Drive \/ \E t \in 1..Tries : Answer(t)

Spec == Init /\ [][Next]_vars /\ WF_vars(Fail) /\ \A t \in 1..Tries : WF_vars(Answer(t))

\* The label is about the last try.
LabelOfTheLastTry == about = try

\* It does not say "loading" for good.
Settles == (status = "loading") ~> (status # "loading")
====
