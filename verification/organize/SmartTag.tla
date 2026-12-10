---- MODULE SmartTag ----
\* Promises of a smart tag (api/smart_tags, api/models/smart_tag.py):
\*  NoRejectedTagged  a photo the user rejected is never in the tag;
\*  ManualKept        a photo the user put in the tag stays in it, and is
\*                    never taken for one the tag added on its own;
\*  AutoTagged        every photo marked "added automatically" is in the tag;
\*  NoHiddenChange    while the scorer counts as current (trained_revision =
\*                    revision), it was trained on the tag's current examples.
\*
\* Actors. The user's edits each run in one transaction that first locks the
\* Tag row (select_for_update), so each is one step here:
\*  Confirm  suggestions.review, a confirmed photo: verdicts of it deleted,
\*           tag.photos.add, revision + 1
\*  Reject   suggestions.review, a rejected photo; views/tags.py remove_photos
\*           with suggestions.reject: tag.photos.remove, verdict REJECTED,
\*           revision + 1
\*  AddHand  views/tags.py add_photos with suggestions.forget_verdicts:
\*           tag.photos.add, verdicts of it deleted, revision + 1
\* The apply job (apply.apply_smart_tag), outside any lock first:
\*  Rank     _matching_ids: the similarity index's photos above the threshold
\*           (any set: the scorer may say anything)
\*  Lock     transaction.atomic + lock_smart_tag
\*  Write    the AUTO and REJECTED verdicts and the tag's photos read again
\*           under the lock; wanted = matching - rejected - (tagged - auto);
\*           remove auto - wanted, add wanted - auto, mark them AUTO, inside
\*           automatic_changes, so the m2m signal (smart_tag.mark_stale)
\*           leaves the revision alone: the examples did not change; unlock.
\* Training (training.train), no lock:
\*  ReadRev  SmartTag.revision
\*  ReadEx   the examples: the tag's photos that are not AUTO
\*  Store    the update filtered on trained_revision < the revision read
\*
\* Mutations: RankUnderNoLock reads verdicts and tag photos with the ranking,
\* outside the lock; RevAfterExamples reads the revision after the examples.
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, MaxUser, MaxApply, MaxTrain, RankUnderNoLock, RevAfterExamples

VARIABLES tagged, auto, rejected, manual, rev, trainedRev, scorer,
          applyPc, sMatch, sTagged, sAuto, sRejected, holder,
          trainPc, tRev, tEx, users, applies, trains

vars == <<tagged, auto, rejected, manual, rev, trainedRev, scorer,
          applyPc, sMatch, sTagged, sAuto, sRejected, holder,
          trainPc, tRev, tEx, users, applies, trains>>

TypeOK ==
  /\ tagged \subseteq Photos /\ auto \subseteq Photos
  /\ rejected \subseteq Photos /\ manual \subseteq Photos
  /\ rev \in Nat /\ trainedRev \in Nat /\ scorer \subseteq Photos
  /\ applyPc \in {"idle", "lock", "write"}
  /\ holder \in {"none", "apply"}
  /\ trainPc \in {"idle", "rev", "ex", "store"}
  /\ users \in 0..MaxUser /\ applies \in 0..MaxApply /\ trains \in 0..MaxTrain

Init ==
  /\ tagged = {} /\ auto = {} /\ rejected = {} /\ manual = {}
  /\ rev = 1 /\ trainedRev = 0 /\ scorer = {}
  /\ applyPc = "idle" /\ sMatch = {} /\ sTagged = {} /\ sAuto = {} /\ sRejected = {}
  /\ holder = "none"
  /\ trainPc = "idle" /\ tRev = 0 /\ tEx = {}
  /\ users = 0 /\ applies = 0 /\ trains = 0

Unrelated == <<applyPc, sMatch, sTagged, sAuto, sRejected, holder, trainPc, tRev, tEx, applies, trains>>

UserStep(p, newTagged, newAuto, newRejected, newManual) ==
  /\ users < MaxUser /\ holder = "none"
  /\ tagged' = newTagged /\ auto' = newAuto
  /\ rejected' = newRejected /\ manual' = newManual
  /\ rev' = rev + 1
  /\ users' = users + 1
  /\ UNCHANGED <<trainedRev, scorer>>
  /\ UNCHANGED Unrelated

Confirm(p) ==
  UserStep(p, tagged \cup {p}, auto \ {p}, rejected \ {p}, manual \cup {p})

Reject(p) ==
  UserStep(p, tagged \ {p}, auto \ {p}, rejected \cup {p}, manual \ {p})

AddHand(p) ==
  UserStep(p, tagged \cup {p}, auto \ {p}, rejected \ {p}, manual \cup {p})

Rank ==
  /\ applyPc = "idle" /\ applies < MaxApply
  /\ sMatch' \in SUBSET Photos
  /\ sTagged' = tagged /\ sAuto' = auto /\ sRejected' = rejected
  /\ applyPc' = "lock"
  /\ applies' = applies + 1
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev, trainedRev, scorer, holder,
                 trainPc, tRev, tEx, users, trains>>

Lock ==
  /\ applyPc = "lock" /\ holder = "none"
  /\ holder' = "apply"
  /\ applyPc' = "write"
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev, trainedRev, scorer,
                 sMatch, sTagged, sAuto, sRejected, trainPc, tRev, tEx, users, applies, trains>>

Write ==
  /\ applyPc = "write"
  /\ LET seenTagged == IF RankUnderNoLock THEN sTagged ELSE tagged
         seenAuto == IF RankUnderNoLock THEN sAuto ELSE auto
         seenRejected == IF RankUnderNoLock THEN sRejected ELSE rejected
         wanted == sMatch \ seenRejected \ (seenTagged \ seenAuto)
         added == wanted \ seenAuto
         removed == seenAuto \ wanted
     IN /\ tagged' = (tagged \ removed) \cup added
        /\ auto' = (auto \ removed) \cup added
  /\ holder' = "none"
  /\ applyPc' = "idle"
  /\ UNCHANGED <<rejected, manual, rev, trainedRev, scorer, sMatch, sTagged, sAuto, sRejected,
                 trainPc, tRev, tEx, users, applies, trains>>

TrainStart ==
  /\ trainPc = "idle" /\ trains < MaxTrain
  /\ trainPc' = IF RevAfterExamples THEN "ex" ELSE "rev"
  /\ trains' = trains + 1
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev, trainedRev, scorer,
                 applyPc, sMatch, sTagged, sAuto, sRejected, holder, tRev, tEx, users, applies>>

ReadRev ==
  /\ trainPc = "rev"
  /\ tRev' = rev
  /\ trainPc' = IF RevAfterExamples THEN "store" ELSE "ex"
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev, trainedRev, scorer,
                 applyPc, sMatch, sTagged, sAuto, sRejected, holder, tEx, users, applies, trains>>

ReadEx ==
  /\ trainPc = "ex"
  /\ tEx' = tagged \ auto
  /\ trainPc' = IF RevAfterExamples THEN "rev" ELSE "store"
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev, trainedRev, scorer,
                 applyPc, sMatch, sTagged, sAuto, sRejected, holder, tRev, users, applies, trains>>

Store ==
  /\ trainPc = "store"
  /\ IF trainedRev < tRev
       THEN trainedRev' = tRev /\ scorer' = tEx
       ELSE UNCHANGED <<trainedRev, scorer>>
  /\ trainPc' = "idle"
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev,
                 applyPc, sMatch, sTagged, sAuto, sRejected, holder, tRev, tEx, users, applies, trains>>

Next ==
  \/ \E p \in Photos : Confirm(p) \/ Reject(p) \/ AddHand(p)
  \/ Rank \/ Lock \/ Write
  \/ TrainStart \/ ReadRev \/ ReadEx \/ Store

Spec == Init /\ [][Next]_vars

NoRejectedTagged == rejected \cap tagged = {}
ManualKept == manual \subseteq tagged \ auto
AutoTagged == auto \subseteq tagged
NoHiddenChange == trainedRev = rev => scorer = tagged \ auto
====
