------------------------------ MODULE EmbeddingPass ------------------------------
(* The smart search pass of the desktop library (library/indexer.ts smartPass *)
(* in a worker(), smart/packs.ts, local-db queries/smart.ts, smart_embed in   *)
(* Rust). Each library file has a version (its size and modified time) and a  *)
(* state in local_asset_smart; what was computed from it is stored with the   *)
(* version and the tag list it comes from.                                    *)
(*  Edit      the file changes on disk: the trigger sets it to pending and    *)
(*            the metadata pass wakes the smart pass                          *)
(*  Unplug    the file cannot be read for now (a USB or network drive is      *)
(*            away); Replug: the next walk of the folder sets 'retry' back to *)
(*            pending and wakes the pass                                      *)
(*  NewTags   an update brings another tags.txt: adoptSmartVersion sets the   *)
(*            finished files to pending                                       *)
(*  Begin     a pass starts: it sees that the feature runs and, with RunAtTop, *)
(*            notes the run (feature.run()) that its answer has to be of      *)
(*  Claim     pendingEmbeddings, after some awaits: the switch can have gone  *)
(*            off since Begin; the pending files with their version; a pass   *)
(*            that finds none puts the worker to sleep                        *)
(*  Embed     smart_embed: the picture is decoded and embedded, or the answer *)
(*            says that the file cannot be read                               *)
(*  Apply     applyEmbeddings for one file: with RunGuard only if smart       *)
(*            search was not turned off since the claim (smartRun), with      *)
(*            VersionGuard only while the file has the claimed version; with  *)
(*            RetryUnread an unreadable file becomes 'retry', not 'done', and *)
(*            with WalkGuard it stays pending if a walk ended since the claim *)
(*  Refuse    the model answers with an error because the feature was turned  *)
(*            off or its files are gone; askModel shows it (failed) unless    *)
(*            the run changed, and then the feature rests until it is turned  *)
(*            on again                                                        *)
(*  TurnOff   the switch goes off, with or without Delete files; a claim can  *)
(*            still be on its way                                             *)
(*  Clear     clearEmbeddings, the last step of Delete files                  *)
(*  TurnOn    waits for a running deletion, then wakes the pass               *)
(*  Restart   the app quits mid-pass: the claim is lost and the pass wakes    *)
(*            at start (counted with the edits)                               *)
(* Text in pictures is the same pass over text_state and local_asset_text     *)
(* (textPass, queries/texts.ts, text_read): both ask through askModel, and    *)
(* its version is the model alone (adoptTextVersion).                         *)
EXTENDS Naturals, FiniteSets
CONSTANTS Assets, MaxEdits, MaxTags, MaxAway, MaxOffs,
          VersionGuard, TagsInPending, WakeOnEdit, RunGuard, RetryUnread, WalkGuard, RunAtTop

VARIABLES version, tags, state, stored, claim, begun, failed, awake, edits, away, trips, on, clearing, cleared, offs
vars == <<version, tags, state, stored, claim, begun, failed, awake, edits, away, trips, on, clearing, cleared, offs>>
file == <<version, tags, edits, away, trips>>
switch == <<on, clearing, cleared, offs, failed>>

None == [from |-> 0, as |-> 0, tags |-> 0]
Unclaimed == [at |-> 0, tags |-> 0, done |-> FALSE, seen |-> FALSE, stale |-> FALSE, walked |-> FALSE]

TypeOK == /\ version \in [Assets -> 1..(MaxEdits + 1)] /\ tags \in 1..MaxTags
          /\ state \in [Assets -> {"pending", "done", "retry"}]
          /\ stored \in [Assets -> [from : 0..(MaxEdits + 1), as : 0..(MaxEdits + 1), tags : 0..MaxTags]]
          /\ claim \in [Assets -> [at : 0..(MaxEdits + 1), tags : 0..MaxTags,
                                   done : BOOLEAN, seen : BOOLEAN, stale : BOOLEAN, walked : BOOLEAN]]
          /\ begun \in {"no", "current", "stale"} /\ failed \in BOOLEAN
          /\ awake \in BOOLEAN /\ edits \in 0..MaxEdits
          /\ away \in [Assets -> BOOLEAN] /\ trips \in 0..MaxAway
          /\ on \in BOOLEAN /\ clearing \in BOOLEAN /\ cleared \in BOOLEAN /\ offs \in 0..MaxOffs

Init == /\ version = [a \in Assets |-> 1] /\ tags = 1
        /\ state = [a \in Assets |-> "pending"]
        /\ stored = [a \in Assets |-> None] /\ claim = [a \in Assets |-> Unclaimed]
        /\ begun = "no" /\ failed = FALSE
        /\ awake = TRUE /\ edits = 0
        /\ away = [a \in Assets |-> FALSE] /\ trips = 0
        /\ on = TRUE /\ clearing = FALSE /\ cleared = FALSE /\ offs = 0

Idle == \A a \in Assets : claim[a] = Unclaimed
Settled(a) == stored[a].as = version[a] /\ stored[a].tags = tags

Edit(a) == /\ edits < MaxEdits /\ ~away[a]
           /\ edits' = edits + 1
           /\ version' = [version EXCEPT ![a] = @ + 1]
           /\ state' = [state EXCEPT ![a] = "pending"]
           /\ awake' = (awake \/ WakeOnEdit)
           /\ UNCHANGED <<tags, stored, claim, begun, away, trips>> /\ UNCHANGED switch

Unplug(a) == /\ trips < MaxAway /\ ~away[a]
             /\ trips' = trips + 1 /\ away' = [away EXCEPT ![a] = TRUE]
             /\ UNCHANGED <<version, tags, state, stored, claim, begun, awake, edits>> /\ UNCHANGED switch

Replug(a) == /\ away[a]
             /\ away' = [away EXCEPT ![a] = FALSE]
             /\ state' = [b \in Assets |-> IF state[b] = "retry" THEN "pending" ELSE state[b]]
             /\ awake' = TRUE
             /\ claim' = [b \in Assets |-> IF claim[b] = Unclaimed THEN Unclaimed
                                            ELSE [claim[b] EXCEPT !.walked = TRUE]]
             /\ UNCHANGED <<version, tags, stored, begun, edits, trips>> /\ UNCHANGED switch

NewTags == /\ tags < MaxTags /\ Idle /\ begun = "no"
           /\ tags' = tags + 1 /\ awake' = TRUE
           /\ state' = [a \in Assets |-> IF TagsInPending /\ state[a] = "done" THEN "pending" ELSE state[a]]
           /\ UNCHANGED <<version, stored, claim, begun, edits, away, trips>> /\ UNCHANGED switch

Begin == /\ awake /\ on /\ ~failed /\ Idle /\ begun = "no"
         /\ begun' = "current"
         /\ UNCHANGED <<state, stored, claim, awake>> /\ UNCHANGED file /\ UNCHANGED switch

Claim == /\ begun # "no"
         /\ begun' = "no"
         /\ IF \E a \in Assets : state[a] = "pending"
            THEN /\ claim' = [a \in Assets |-> IF state[a] = "pending" THEN [Unclaimed EXCEPT !.at = version[a], !.stale = RunAtTop /\ begun = "stale"]
                                               ELSE Unclaimed]
                 /\ UNCHANGED awake
            ELSE /\ awake' = FALSE /\ UNCHANGED claim
         /\ UNCHANGED <<state, stored>> /\ UNCHANGED file /\ UNCHANGED switch

Embed(a) == /\ claim[a] # Unclaimed /\ ~claim[a].done
            /\ claim' = [claim EXCEPT ![a].tags = tags, ![a].done = TRUE, ![a].seen = ~away[a]]
            /\ UNCHANGED <<state, stored, begun, awake>> /\ UNCHANGED file /\ UNCHANGED switch

Refuse == /\ ~Idle /\ ~on /\ \E a \in Assets : claim[a] # Unclaimed /\ ~claim[a].done
          /\ failed' = (failed \/ \E a \in Assets : claim[a] # Unclaimed /\ (~RunGuard \/ ~claim[a].stale))
          /\ claim' = [a \in Assets |-> Unclaimed]
          /\ UNCHANGED <<state, stored, begun, awake, on, clearing, cleared, offs>> /\ UNCHANGED file

Accepted(a) == /\ ~RunGuard \/ ~claim[a].stale
               /\ ~VersionGuard \/ version[a] = claim[a].at

Apply(a) == /\ claim[a] # Unclaimed /\ claim[a].done
            /\ IF ~Accepted(a) THEN UNCHANGED <<state, stored>>
               ELSE IF claim[a].seen
               THEN /\ stored' = [stored EXCEPT ![a] = [from |-> claim[a].at,
                                                        as |-> IF VersionGuard THEN claim[a].at ELSE version[a],
                                                        tags |-> claim[a].tags]]
                    /\ state' = [state EXCEPT ![a] = "done"]
               ELSE /\ state' = [state EXCEPT ![a] = IF ~RetryUnread THEN "done"
                                                      ELSE IF WalkGuard /\ claim[a].walked THEN @ ELSE "retry"]
                    /\ UNCHANGED stored
            /\ claim' = [claim EXCEPT ![a] = Unclaimed]
            /\ UNCHANGED <<begun, awake>> /\ UNCHANGED file /\ UNCHANGED switch

TurnOff(delete) == /\ on /\ offs < MaxOffs
                   /\ on' = FALSE /\ offs' = offs + 1 /\ clearing' = delete
                   /\ claim' = [a \in Assets |-> IF claim[a] = Unclaimed THEN Unclaimed
                                                 ELSE [claim[a] EXCEPT !.stale = TRUE]]
                   /\ begun' = IF begun = "no" THEN "no" ELSE "stale"
                   /\ failed' = FALSE
                   /\ UNCHANGED <<state, stored, awake, cleared>> /\ UNCHANGED file

Clear == /\ clearing
         /\ clearing' = FALSE /\ cleared' = TRUE
         /\ stored' = [a \in Assets |-> None] /\ state' = [a \in Assets |-> "pending"]
         /\ UNCHANGED <<claim, begun, failed, awake, on, offs>> /\ UNCHANGED file

TurnOn == /\ ~on /\ ~clearing
          /\ on' = TRUE /\ cleared' = FALSE /\ awake' = TRUE /\ failed' = FALSE
          /\ UNCHANGED <<state, stored, claim, begun, clearing, offs>> /\ UNCHANGED file

Restart == /\ ~Idle /\ edits < MaxEdits
           /\ claim' = [a \in Assets |-> Unclaimed] /\ begun' = "no" /\ awake' = TRUE /\ edits' = edits + 1
           /\ UNCHANGED <<version, tags, state, stored, away, trips>> /\ UNCHANGED switch

Next == \/ \E a \in Assets : Edit(a) \/ Embed(a) \/ Apply(a) \/ Unplug(a) \/ Replug(a)
        \/ NewTags \/ Begin \/ Claim \/ Refuse \/ Restart \/ TurnOff(TRUE) \/ TurnOff(FALSE) \/ Clear \/ TurnOn

Spec == Init /\ [][Next]_vars /\ WF_vars(Begin) /\ WF_vars(Claim) /\ WF_vars(Clear)
        /\ \A a \in Assets : WF_vars(Embed(a)) /\ WF_vars(Apply(a))

RecordedIsOfItsVersion == \A a \in Assets : stored[a] # None => stored[a].from = stored[a].as
CurrentIsTrue == \A a \in Assets : stored[a].as = version[a] => stored[a].from = version[a]
NoErrorWhileOff == failed => on
ClearedStaysEmpty == cleared => \A a \in Assets : stored[a] = None
AllEmbedded == <>[](\A a \in Assets : on /\ ~away[a] => Settled(a))
================================================================================
