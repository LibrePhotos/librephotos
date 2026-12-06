--------------------------- MODULE RotationPreview ---------------------------
(***************************************************************************)
(* A photo turned in the viewer: the picture turns on screen at once, the  *)
(* server turns it later, and the turn on screen ends when the picture the *)
(* server made is there (lightbox/photoTurns.ts, usePhotoRotation.ts).     *)
(*                                                                         *)
(* Click        rotate(): one quarter turn on screen, one request. The     *)
(*              newest picture the app knows of may be an older one.       *)
(* Turn, Refuse the server turns the photo, or does not. It may do so      *)
(*              after the app has lost the connection.                     *)
(* OtherTab     another tab or device turns the photo.                     *)
(* Rendered,    with Lag the picture of a turn is rendered after the turn, *)
(* OtherRendered and published only when no turn came since; the answer    *)
(*              comes after the render.                                    *)
(* Accepted     the answer arrives. With WaitPending, an answer saying     *)
(*              that a newer picture is still being rendered keeps the     *)
(*              turn on screen and asks for the photo as after Lost.       *)
(* Refused      a refusal arrives: the turn on screen ends.                *)
(* Lost         no answer arrives. The turn stays on screen, and the app   *)
(*              asks for the photo again and again for a minute (Watch).   *)
(* AskNew       it hears of a picture newer than the one it knows: the     *)
(*              turn on screen ends and the picture loads again.           *)
(* GiveUp       the minute is over. It is longer than the server takes,    *)
(*              and the last question was answered, unless TooLate.        *)
(* Fetch, Show  the browser reads the picture of the newest version and    *)
(*              draws it; a version it has read once it never reads again. *)
(* Leave, Back  the user steps to another photo and returns. With Remember *)
(*              the turns and the version are kept per photo, without it   *)
(*              they start over.                                           *)
(*                                                                         *)
(* Watch = "minute" is the code, "once" asks one time and loads the        *)
(* picture whatever the answer, "no" just ends the turn on screen.         *)
(* OnlyLoaded: a drawn picture ends the turns it was loaded for, not those *)
(* made since. LatestOnly: only the newest request's answer counts.        *)
(***************************************************************************)
EXTENDS Integers, FiniteSets

CONSTANTS MaxClicks, MaxOther, MaxLeaves, Watch, OnlyLoaded, LatestOnly, Remember, TooLate, Lag, WaitPending

VARIABLES own, other, srv, app, seen, turns, stale, version, last, cache, pic, here, leaves,
          pubOwn, pubOther, revs, fence, ticket, otherTicket

server == <<own, other, srv, pubOwn, pubOther, revs, fence, ticket, otherTicket>>
screen == <<version, last, cache, pic, here, leaves>>
vars == <<server, app, seen, turns, stale, screen>>

Ids == 1..MaxClicks
Versions == 0..(4 * MaxClicks + 2 * MaxOther)
NotRead == [own |-> -1, other |-> -1]
Revision == revs
Published == pubOwn = own /\ pubOther = other
Publish(o, t) == pubOwn' = o /\ pubOther' = t /\ revs' = revs + 1
NoPublish == UNCHANGED <<pubOwn, pubOther, revs>>

Init ==
  /\ own = 0 /\ other = 0
  /\ pubOwn = 0 /\ pubOther = 0 /\ revs = 0 /\ fence = 0
  /\ ticket = [i \in Ids |-> 0] /\ otherTicket = 0
  /\ srv = [i \in Ids |-> "none"]
  /\ app = [i \in Ids |-> "none"]
  /\ seen = [i \in Ids |-> 0]
  /\ turns = [i \in Ids |-> "none"]
  /\ stale = FALSE
  /\ version = 0 /\ last = 0
  /\ cache = [v \in Versions |-> IF v = 0 THEN [own |-> 0, other |-> 0] ELSE NotRead]
  /\ pic = [version |-> 0, own |-> 0]
  /\ here = TRUE /\ leaves = 0

Newest(i) == \A j \in Ids : app[j] # "none" => j <= i

Click ==
  /\ here
  /\ \E i \in Ids, known \in 0..Revision :
       /\ app[i] = "none" /\ \A j \in 1..(i - 1) : app[j] # "none"
       /\ srv' = [srv EXCEPT ![i] = "sent"]
       /\ app' = [app EXCEPT ![i] = "waiting"]
       /\ seen' = [seen EXCEPT ![i] = known]
       /\ turns' = [turns EXCEPT ![i] = "sent"]
  /\ UNCHANGED <<own, other, pubOwn, pubOther, revs, fence, ticket, otherTicket, stale, screen>>

Turn(i) ==
  /\ srv[i] = "sent"
  /\ own' = own + 1 /\ fence' = fence + 1
  /\ IF Lag
       THEN /\ srv' = [srv EXCEPT ![i] = "rendering"]
            /\ ticket' = [ticket EXCEPT ![i] = fence + 1]
            /\ NoPublish
       ELSE /\ srv' = [srv EXCEPT ![i] = "turned"]
            /\ Publish(own + 1, other)
            /\ UNCHANGED ticket
  /\ UNCHANGED <<other, otherTicket, app, seen, turns, stale, screen>>

Rendered(i) ==
  /\ srv[i] = "rendering" /\ srv' = [srv EXCEPT ![i] = "turned"]
  /\ IF ticket[i] = fence THEN Publish(own, other) ELSE NoPublish
  /\ UNCHANGED <<own, other, fence, ticket, otherTicket, app, seen, turns, stale, screen>>

Refuse(i) ==
  /\ srv[i] = "sent" /\ srv' = [srv EXCEPT ![i] = "refused"]
  /\ UNCHANGED <<own, other, pubOwn, pubOther, revs, fence, ticket, otherTicket, app, seen, turns, stale, screen>>

OtherTab ==
  /\ other < MaxOther /\ other' = other + 1 /\ fence' = fence + 1
  /\ IF Lag
       THEN otherTicket' = fence + 1 /\ NoPublish
       ELSE Publish(own, other + 1) /\ UNCHANGED otherTicket
  /\ UNCHANGED <<own, srv, ticket, app, seen, turns, stale, screen>>

OtherRendered ==
  /\ otherTicket # 0 /\ otherTicket' = 0
  /\ IF otherTicket = fence THEN Publish(own, other) ELSE NoPublish
  /\ UNCHANGED <<own, other, srv, fence, ticket, app, seen, turns, stale, screen>>

Settle(after, new) ==
  IF ~(stale \/ new) \/ \E j \in Ids : after[j] = "sent"
    THEN turns' = after /\ stale' = (stale \/ new) /\ UNCHANGED <<version, last>>
    ELSE /\ turns' = [j \in Ids |-> IF after[j] = "taken" THEN "loading" ELSE after[j]]
         /\ stale' = FALSE
         /\ version' = last + 1 /\ last' = last + 1

Ignored == ~Remember /\ ~here
Same == UNCHANGED <<turns, stale, version, last>>
Ended(i) == [turns EXCEPT ![i] = "none"]

Accepted(i) ==
  /\ app[i] = "waiting" /\ srv[i] = "turned"
  /\ IF WaitPending /\ ~Published
       THEN app' = [app EXCEPT ![i] = "asking"] /\ Same
       ELSE
         /\ app' = [app EXCEPT ![i] = "done"]
         /\ LET after == IF turns[i] = "sent" THEN [turns EXCEPT ![i] = "taken"] ELSE turns
            IN IF Ignored THEN Same
               ELSE IF LatestOnly /\ ~Newest(i)
                 THEN turns' = after /\ UNCHANGED <<stale, version, last>>
                 ELSE Settle(after, TRUE)
  /\ UNCHANGED <<server, seen, cache, pic, here, leaves>>

Refused(i) ==
  /\ app[i] = "waiting" /\ srv[i] = "refused"
  /\ app' = [app EXCEPT ![i] = "done"]
  /\ IF Ignored THEN Same ELSE Settle(Ended(i), FALSE)
  /\ UNCHANGED <<server, seen, cache, pic, here, leaves>>

Lost(i) ==
  /\ app[i] = "waiting"
  /\ app' = [app EXCEPT ![i] = IF Watch = "no" THEN "done" ELSE "asking"]
  /\ IF Watch # "no" \/ Ignored THEN Same ELSE Settle(Ended(i), FALSE)
  /\ UNCHANGED <<server, seen, cache, pic, here, leaves>>

AskNew(i) ==
  /\ app[i] = "asking"
  /\ Watch = "once" \/ Revision # seen[i]
  /\ app' = [app EXCEPT ![i] = IF Watch = "once" THEN "done" ELSE "asking"]
  /\ seen' = [seen EXCEPT ![i] = Revision]
  /\ IF Ignored THEN Same ELSE Settle(Ended(i), TRUE)
  /\ UNCHANGED <<server, cache, pic, here, leaves>>

GiveUp(i) ==
  /\ app[i] = "asking" /\ Watch = "minute"
  /\ TooLate \/ (srv[i] \notin {"sent", "rendering"} /\ seen[i] = Revision /\ Published)
  /\ app' = [app EXCEPT ![i] = "done"]
  /\ IF Ignored THEN Same ELSE Settle(Ended(i), FALSE)
  /\ UNCHANGED <<server, seen, cache, pic, here, leaves>>

Fetch ==
  /\ here /\ cache[version] = NotRead
  /\ cache' = [cache EXCEPT ![version] = [own |-> pubOwn, other |-> pubOther]]
  /\ UNCHANGED <<server, app, seen, turns, stale, version, last, pic, here, leaves>>

Show ==
  /\ here /\ cache[version] # NotRead /\ pic.version # version
  /\ pic' = [version |-> version, own |-> cache[version].own]
  /\ turns' = [i \in Ids |-> IF turns[i] = "loading" \/ ~OnlyLoaded THEN "none" ELSE turns[i]]
  /\ UNCHANGED <<server, app, seen, stale, version, last, cache, here, leaves>>

Leave ==
  /\ here /\ leaves < MaxLeaves
  /\ here' = FALSE /\ leaves' = leaves + 1
  /\ pic' = [version |-> -1, own |-> 0]
  /\ version' = IF Remember THEN version ELSE 0
  /\ turns' = IF Remember THEN turns ELSE [i \in Ids |-> "none"]
  /\ UNCHANGED <<server, app, seen, stale, last, cache>>

Back ==
  /\ ~here /\ here' = TRUE
  /\ UNCHANGED <<server, app, seen, turns, stale, version, last, cache, pic, leaves>>

Next ==
  \/ Click \/ OtherTab \/ OtherRendered \/ Fetch \/ Show \/ Leave \/ Back
  \/ \E i \in Ids : Turn(i) \/ Rendered(i) \/ Refuse(i) \/ Accepted(i) \/ Refused(i) \/ Lost(i) \/ AskNew(i) \/ GiveUp(i)

Spec ==
  /\ Init /\ [][Next]_vars
  /\ WF_vars(Fetch) /\ WF_vars(Show) /\ WF_vars(Back) /\ WF_vars(OtherRendered)
  /\ \A i \in Ids :
       /\ WF_vars(Turn(i) \/ Refuse(i)) /\ WF_vars(Rendered(i))
       /\ WF_vars(Accepted(i) \/ Refused(i) \/ Lost(i))
       /\ WF_vars(AskNew(i)) /\ WF_vars(GiveUp(i))

TypeOK ==
  /\ own \in 0..MaxClicks /\ other \in 0..MaxOther
  /\ srv \in [Ids -> {"none", "sent", "rendering", "turned", "refused"}]
  /\ app \in [Ids -> {"none", "waiting", "asking", "done"}]
  /\ turns \in [Ids -> {"none", "sent", "taken", "loading"}]
  /\ version \in Versions /\ last \in Versions

OnScreen == pic.own + Cardinality({i \in Ids : turns[i] # "none"})

Quiet ==
  /\ here /\ pic.version = version
  /\ \A i \in Ids : app[i] \in {"none", "done"}

ShowsEveryTurn == Quiet => OnScreen = own

EndsEarly(i) == turns[i] = "sent" /\ turns'[i] = "none" /\ app'[i] = "waiting"

TurnsLast == [][\A i \in Ids : ~EndsEarly(i)]_vars

Settles == []<>Quiet
=============================================================================
