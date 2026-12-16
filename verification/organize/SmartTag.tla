---- MODULE SmartTag ----
\* Promises of a smart tag (api/smart_tags, api/models/smart_tag.py):
\*  NoRejectedTagged  a photo the user rejected is never in the tag;
\*  ManualKept        a photo the user put in the tag stays in it, and is
\*                    never taken for one the tag added on its own;
\*  AutoTagged        every photo marked "added automatically" is in the tag;
\*  NoHiddenChange    while the scorer counts as current (trained_revision =
\*                    revision), it was trained on the tag's current examples;
\*  ChosenExamples    every photo the tag learns from (in it, not AUTO) is one
\*                    the user put in.
\*
\* Actors. The user's edits each run in one transaction that first locks the
\* Tag row (select_for_update), so each is one step here:
\*  Confirm  suggestions.review, a confirmed photo: verdicts of it deleted,
\*           tag.photos.add, revision + 1; no keyword write
\*  Reject   suggestions.review, a rejected photo; views/tags.py remove_photos
\*           with suggestions.reject: tag.photos.remove, verdict REJECTED,
\*           revision + 1; remove_photos also writes the file's keywords
\*           (edits.tags_changed), so a photo taken out of the tag loses its
\*           keyword
\*  AddHand  views/tags.py add_photos with suggestions.forget_verdicts:
\*           tag.photos.add, verdicts of it deleted, revision + 1, and the
\*           keyword written (edits.tags_changed)
\* The apply job (apply.apply_smart_tag), outside any lock first:
\*  Rank     _matching_ids: the similarity index's photos above the threshold
\*           (any set: the scorer may say anything)
\*  Lock     transaction.atomic + lock_smart_tag
\*  Write    the AUTO and REJECTED verdicts and the tag's photos read again
\*           under the lock; wanted = matching - rejected - (tagged - auto);
\*           remove auto - wanted, add wanted - auto, mark them AUTO, inside
\*           automatic_changes, so the m2m signal (smart_tag.mark_stale)
\*           leaves the revision alone: the examples did not change; unlock.
\*           No keyword write.
\* Training (training.train), no lock:
\*  ReadRev  SmartTag.revision
\*  ReadEx   the examples: the tag's photos that are not AUTO
\*  Store    the update filtered on trained_revision < the revision read
\* Files, no lock:
\*  WriteFiles  metadata/library_write.py "Write metadata to files": adds
\*              keyword_names(photo), the photo's tags without the ones its
\*              smart tag added on its own, to the file's keywords
\*  Rescan      models/tag.py link_tags_from_keywords: every keyword of the
\*              file becomes a link to its tag, an ordinary add, so the m2m
\*              signal bumps the revision
\*
\* Mutations: RankUnderNoLock reads verdicts and tag photos with the ranking,
\* outside the lock; RevAfterExamples reads the revision after the examples;
\* WriteAutoKeywords writes every tag of the photo, the automatic ones too.
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, MaxUser, MaxApply, MaxTrain, MaxFiles,
          RankUnderNoLock, RevAfterExamples, WriteAutoKeywords

VARIABLES tagged, auto, rejected, manual, rev, trainedRev, scorer,
          applyPc, sMatch, sTagged, sAuto, sRejected, holder,
          trainPc, tRev, tEx, users, applies, trains, keywords, files

vars == <<tagged, auto, rejected, manual, rev, trainedRev, scorer,
          applyPc, sMatch, sTagged, sAuto, sRejected, holder,
          trainPc, tRev, tEx, users, applies, trains, keywords, files>>

TypeOK ==
  /\ tagged \subseteq Photos /\ auto \subseteq Photos
  /\ rejected \subseteq Photos /\ manual \subseteq Photos
  /\ rev \in Nat /\ trainedRev \in Nat /\ scorer \subseteq Photos
  /\ applyPc \in {"idle", "lock", "write"}
  /\ holder \in {"none", "apply"}
  /\ trainPc \in {"idle", "rev", "ex", "store"}
  /\ users \in 0..MaxUser /\ applies \in 0..MaxApply /\ trains \in 0..MaxTrain
  /\ keywords \subseteq Photos /\ files \in 0..MaxFiles

Init ==
  /\ tagged = {} /\ auto = {} /\ rejected = {} /\ manual = {}
  /\ rev = 1 /\ trainedRev = 0 /\ scorer = {}
  /\ applyPc = "idle" /\ sMatch = {} /\ sTagged = {} /\ sAuto = {} /\ sRejected = {}
  /\ holder = "none"
  /\ trainPc = "idle" /\ tRev = 0 /\ tEx = {}
  /\ users = 0 /\ applies = 0 /\ trains = 0
  /\ keywords = {} /\ files = 0

Unrelated == <<applyPc, sMatch, sTagged, sAuto, sRejected, holder, trainPc, tRev, tEx, applies, trains, files>>

UserStep(p, newTagged, newAuto, newRejected, newManual, newKeywords) ==
  /\ users < MaxUser /\ holder = "none"
  /\ tagged' = newTagged /\ auto' = newAuto
  /\ rejected' = newRejected /\ manual' = newManual
  /\ keywords' = newKeywords
  /\ rev' = rev + 1
  /\ users' = users + 1
  /\ UNCHANGED <<trainedRev, scorer>>
  /\ UNCHANGED Unrelated

Confirm(p) ==
  UserStep(p, tagged \cup {p}, auto \ {p}, rejected \ {p}, manual \cup {p}, keywords)

Reject(p) ==
  UserStep(p, tagged \ {p}, auto \ {p}, rejected \cup {p}, manual \ {p},
           IF p \in tagged THEN keywords \ {p} ELSE keywords)

AddHand(p) ==
  UserStep(p, tagged \cup {p}, auto \ {p}, rejected \ {p}, manual \cup {p}, keywords \cup {p})

Rank ==
  /\ applyPc = "idle" /\ applies < MaxApply
  /\ sMatch' \in SUBSET Photos
  /\ sTagged' = tagged /\ sAuto' = auto /\ sRejected' = rejected
  /\ applyPc' = "lock"
  /\ applies' = applies + 1
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev, trainedRev, scorer, holder,
                 trainPc, tRev, tEx, users, trains, keywords, files>>

Lock ==
  /\ applyPc = "lock" /\ holder = "none"
  /\ holder' = "apply"
  /\ applyPc' = "write"
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev, trainedRev, scorer,
                 sMatch, sTagged, sAuto, sRejected, trainPc, tRev, tEx, users, applies, trains,
                 keywords, files>>

Write ==
  /\ applyPc = "write"
  /\ LET seenTagged == IF RankUnderNoLock THEN sTagged ELSE tagged
         seenAuto == IF RankUnderNoLock THEN sAuto ELSE auto
         seenRejected == IF RankUnderNoLock THEN sRejected ELSE rejected
         wanted == (sMatch \ seenRejected) \ (seenTagged \ seenAuto)
         added == wanted \ seenAuto
         removed == seenAuto \ wanted
     IN /\ tagged' = (tagged \ removed) \cup added
        /\ auto' = (auto \ removed) \cup added
  /\ holder' = "none"
  /\ applyPc' = "idle"
  /\ UNCHANGED <<rejected, manual, rev, trainedRev, scorer, sMatch, sTagged, sAuto, sRejected,
                 trainPc, tRev, tEx, users, applies, trains, keywords, files>>

TrainStart ==
  /\ trainPc = "idle" /\ trains < MaxTrain
  /\ trainPc' = IF RevAfterExamples THEN "ex" ELSE "rev"
  /\ trains' = trains + 1
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev, trainedRev, scorer,
                 applyPc, sMatch, sTagged, sAuto, sRejected, holder, tRev, tEx, users, applies,
                 keywords, files>>

ReadRev ==
  /\ trainPc = "rev"
  /\ tRev' = rev
  /\ trainPc' = IF RevAfterExamples THEN "store" ELSE "ex"
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev, trainedRev, scorer,
                 applyPc, sMatch, sTagged, sAuto, sRejected, holder, tEx, users, applies, trains,
                 keywords, files>>

ReadEx ==
  /\ trainPc = "ex"
  /\ tEx' = tagged \ auto
  /\ trainPc' = IF RevAfterExamples THEN "rev" ELSE "store"
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev, trainedRev, scorer,
                 applyPc, sMatch, sTagged, sAuto, sRejected, holder, tRev, users, applies, trains,
                 keywords, files>>

Store ==
  /\ trainPc = "store"
  /\ IF trainedRev < tRev
       THEN trainedRev' = tRev /\ scorer' = tEx
       ELSE UNCHANGED <<trainedRev, scorer>>
  /\ trainPc' = "idle"
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev,
                 applyPc, sMatch, sTagged, sAuto, sRejected, holder, tRev, tEx, users, applies, trains,
                 keywords, files>>

WriteFiles ==
  /\ files < MaxFiles
  /\ keywords' = keywords \cup (IF WriteAutoKeywords THEN tagged ELSE tagged \ auto)
  /\ files' = files + 1
  /\ UNCHANGED <<tagged, auto, rejected, manual, rev, trainedRev, scorer,
                 applyPc, sMatch, sTagged, sAuto, sRejected, holder,
                 trainPc, tRev, tEx, users, applies, trains>>

Rescan ==
  /\ files < MaxFiles
  /\ tagged' = tagged \cup keywords
  /\ rev' = IF keywords \subseteq tagged THEN rev ELSE rev + 1
  /\ files' = files + 1
  /\ UNCHANGED <<auto, rejected, manual, trainedRev, scorer,
                 applyPc, sMatch, sTagged, sAuto, sRejected, holder,
                 trainPc, tRev, tEx, users, applies, trains, keywords>>

Next ==
  \/ \E p \in Photos : Confirm(p) \/ Reject(p) \/ AddHand(p)
  \/ Rank \/ Lock \/ Write
  \/ TrainStart \/ ReadRev \/ ReadEx \/ Store
  \/ WriteFiles \/ Rescan

Spec == Init /\ [][Next]_vars

NoRejectedTagged == rejected \cap tagged = {}
ManualKept == manual \subseteq tagged \ auto
AutoTagged == auto \subseteq tagged
NoHiddenChange == trainedRev = rev => scorer = tagged \ auto
ChosenExamples == tagged \ auto \subseteq manual
====
