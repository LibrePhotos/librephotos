--------------------------- MODULE FavoriteAnswer ---------------------------
(* A favorite toggled in the desktop app on a file the server also has.      *)
(* The app writes a guess into the file at once (0 or Min stars); the server *)
(* answers with the rating the photo really goes back to, and the app then   *)
(* writes that one into the file.                                            *)
(* Code (apps/desktop/src/edits):                                            *)
(*  Toggle, Stars  savePhotoEdit in the file's lane: the file is written and *)
(*           the edit waits for its place in the outbox (unsent)             *)
(*  Enqueue  finishSync -> queueServerEdit: a rating and a favorite share a  *)
(*           key, so the newest replaces the one that waits (queue)          *)
(*  Claim    claimOutboxEntry                                                *)
(*  Serve    the server: /photosedit/rating/ stores the rating, /favorite/   *)
(*           changes the rating only when the flag differs                   *)
(*  Lost     no answer arrived: retryOutboxEntry, dropped when a newer edit  *)
(*           of the key waits                                                *)
(*  Settle   takeServerRating in the lane, then completeOutboxEntry          *)
(*  Foreign  another program writes a rating into the file                   *)
EXTENDS Naturals
CONSTANTS MaxEdits, SendFavorite, Settles, AskNewer, AskFile

Min == 2
Ratings == 0..3
Nothing == [kind |-> "none", value |-> 0, guess |-> 0]
Edits == {Nothing} \cup [kind : {"favorite", "rating"}, value : Ratings, guess : Ratings]
Unset == 9

VARIABLES file, unsent, queue, flying, answer, server, below, above, edits, stars, foreign, lost, first
vars == <<file, unsent, queue, flying, answer, server, below, above, edits, stars, foreign, lost, first>>

TypeOK == /\ file \in Ratings /\ unsent \in Edits /\ queue \in Edits /\ flying \in Edits
          /\ answer \in Ratings \cup {Unset} /\ server \in Ratings /\ below \in 0..1 /\ above \in 2..3
          /\ edits \in 0..MaxEdits /\ stars \in BOOLEAN /\ foreign \in Ratings \cup {Unset} /\ lost \in BOOLEAN
          /\ first \subseteq Ratings

Init == /\ server \in Ratings /\ file = server
        /\ below \in (IF server < Min THEN {server} ELSE 0..1)
        /\ above \in (IF server >= Min THEN {server} ELSE 2..3)
        /\ unsent = Nothing /\ queue = Nothing /\ flying = Nothing /\ answer = Unset
        /\ edits = 0 /\ stars = FALSE /\ foreign = Unset /\ lost = FALSE /\ first = {below, above}

Save(edit) == /\ edits < MaxEdits /\ edits' = edits + 1
              /\ file' = edit.guess /\ unsent' = edit /\ foreign' = Unset
              /\ UNCHANGED <<queue, flying, answer, server, below, above, lost, first>>
Toggle == LET guess == IF file >= Min THEN 0 ELSE Min
          IN /\ Save([kind |-> IF SendFavorite THEN "favorite" ELSE "rating", value |-> guess, guess |-> guess])
             /\ UNCHANGED stars
Stars == \E r \in Ratings : Save([kind |-> "rating", value |-> r, guess |-> r]) /\ stars' = TRUE

Enqueue == /\ unsent # Nothing /\ queue' = unsent /\ unsent' = Nothing
           /\ UNCHANGED <<file, flying, answer, server, below, above, edits, stars, foreign, lost, first>>
Claim == /\ flying = Nothing /\ queue # Nothing /\ flying' = queue /\ queue' = Nothing
         /\ UNCHANGED <<file, unsent, answer, server, below, above, edits, stars, foreign, lost, first>>

Given(edit) == IF edit.kind = "rating" THEN edit.value
               ELSE IF (edit.value >= Min) = (server >= Min) THEN server
               ELSE IF edit.value >= Min THEN above ELSE below
Serve == /\ flying # Nothing /\ answer = Unset
         /\ LET now == Given(flying)
            IN /\ server' = now /\ answer' = now
               /\ below' = IF now < Min THEN now ELSE below
               /\ above' = IF now >= Min THEN now ELSE above
         /\ UNCHANGED <<file, unsent, queue, flying, edits, stars, foreign, lost, first>>
Lost == /\ answer # Unset /\ ~lost /\ lost' = TRUE /\ answer' = Unset
        /\ queue' = (IF queue = Nothing THEN flying ELSE queue) /\ flying' = Nothing
        /\ UNCHANGED <<file, unsent, server, below, above, edits, stars, foreign, first>>

Newer == unsent # Nothing \/ queue # Nothing
Takes == /\ Settles /\ flying.kind = "favorite"
         /\ (AskNewer => ~Newer) /\ (AskFile => file = flying.guess)
Settle == /\ answer # Unset
          /\ file' = (IF Takes THEN answer ELSE file)
          /\ flying' = Nothing /\ answer' = Unset
          /\ UNCHANGED <<unsent, queue, server, below, above, edits, stars, foreign, lost, first>>
Foreign == /\ foreign = Unset /\ \E r \in Ratings \ {file} : file' = r /\ foreign' = r
           /\ UNCHANGED <<unsent, queue, flying, answer, server, below, above, edits, stars, lost, first>>

Next == Toggle \/ Stars \/ Enqueue \/ Claim \/ Serve \/ Lost \/ Settle \/ Foreign
Spec == Init /\ [][Next]_vars /\ WF_vars(Enqueue) /\ WF_vars(Claim) /\ WF_vars(Serve) /\ WF_vars(Settle)

Idle == unsent = Nothing /\ queue = Nothing /\ flying = Nothing
SameAsServer == (Idle /\ foreign = Unset) => file = server
ForeignStays == foreign # Unset => file = foreign
Lossless == ~stars => server \in first
Settled == <>[]Idle
=============================================================================
