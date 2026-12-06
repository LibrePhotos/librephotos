--------------------------- MODULE EmptyTrashCount ---------------------------
(* The trash count behind the Empty trash button (GET
   /api/photosedit/empty-trash/, useTrashCountQuery, EmptyTrashButton.tsx)
   and the Empty trash job it starts (empty_trash_job), while photos move
   in and out of the trash in this tab and elsewhere and a photo's file
   record goes away.

   `trash` is every row empty_trash_job deletes: owned, in_trashcan, not
   removed. `fileless` are the photos without a main file; the day lists
   of the Trash page leave them out.

   Invalidate       window focus or anything that refreshes every grid
                    (invalidatePhotoLists): the count refetches.
   Read, Land       the server counts (trashed_photos(user).count(); with
                    UseListed the sum of the trash day lists, the code
                    before 1.8.0) and the answer reaches the cache.
   Toggle(p)        this tab trashes or restores p (setPhotosDeleted);
                    onSuccess runs applyTrashToggleToGrids, whose final
                    invalidateQueries covers photoGridKeys.trashCount
                    (RefreshOnToggle).
   Purge(p)         this tab deletes p permanently
                    (usePurgeDeletedPhotosMutation); onSuccess invalidates
                    photoGridKeys.trashCount (RefreshOnPurge).
   Resolve(p)       this tab resolves a duplicate group and trashes the
                    other copy p (useResolveDuplicateMutation); onSuccess
                    invalidates photoGridKeys.trashCount
                    (RefreshOnDuplicates).
   Revert(p)        this tab reverts a resolved group and restores p from
                    the trash (useRevertDuplicateMutation); onSuccess
                    invalidates photoGridKeys.trashCount
                    (RefreshOnDuplicates).
   Elsewhere(p)     another tab or device trashes or restores p; this tab
                    learns it at the next Invalidate.
   Refused          a Delete permanently of this tab answers 409
                    selection_changed after a change elsewhere: the tab now
                    knows its trash moved, and onError invalidates
                    photoGridKeys.trashCount (RefreshOnRefusal).
   FileGone(p)      p's File row goes (a rescan, a missing drive).
   Open             the dialog shows "n photos" from the cached count;
                    the button only shows with a count above 0.
   Run              empty_trash_job: every row of `trash` is removed.
   JobEnd           useFollowEmptyTrashJob: invalidatePhotoLists. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, UseListed, RefreshOnToggle, RefreshOnPurge,
          RefreshOnDuplicates, RefreshOnRefusal

VARIABLES trash, fileless, removed, cnt, answer, fetch, stale, external,
          phase, n, dirty, deleted

vars == <<trash, fileless, removed, cnt, answer, fetch, stale, external,
          phase, n, dirty, deleted>>

CountOf(t, f) == IF UseListed THEN Cardinality(t \ f) ELSE Cardinality(t)

Init ==
  /\ trash \in SUBSET Photos /\ fileless \in SUBSET Photos /\ removed = {}
  /\ cnt = CountOf(trash, fileless) /\ answer = 0
  /\ fetch = "none" /\ stale = FALSE /\ external = FALSE
  /\ phase = "idle" /\ n = 0 /\ dirty = FALSE /\ deleted = {}

Refetch(on) ==
  IF on THEN fetch' = "sent" /\ stale' = TRUE ELSE UNCHANGED <<fetch, stale>>

Invalidate ==
  /\ fetch' = "sent" /\ stale' = TRUE /\ external' = FALSE
  /\ UNCHANGED <<trash, fileless, removed, cnt, answer, phase, n, dirty, deleted>>

Read ==
  /\ fetch = "sent"
  /\ fetch' = "answered" /\ answer' = CountOf(trash, fileless)
  /\ UNCHANGED <<trash, fileless, removed, cnt, stale, external, phase, n, dirty, deleted>>

Land ==
  /\ fetch = "answered"
  /\ fetch' = "none" /\ cnt' = answer /\ stale' = FALSE
  /\ UNCHANGED <<trash, fileless, removed, answer, external, phase, n, dirty, deleted>>

Toggle(p) ==
  /\ phase = "idle" /\ p \notin removed
  /\ trash' = IF p \in trash THEN trash \ {p} ELSE trash \cup {p}
  /\ Refetch(RefreshOnToggle)
  /\ UNCHANGED <<fileless, removed, cnt, answer, external, phase, n, dirty, deleted>>

Purge(p) ==
  /\ phase = "idle" /\ p \in trash
  /\ trash' = trash \ {p} /\ removed' = removed \cup {p}
  /\ Refetch(RefreshOnPurge)
  /\ UNCHANGED <<fileless, cnt, answer, external, phase, n, dirty, deleted>>

Resolve(p) ==
  /\ phase = "idle" /\ p \notin removed /\ p \notin trash
  /\ trash' = trash \cup {p}
  /\ Refetch(RefreshOnDuplicates)
  /\ UNCHANGED <<fileless, removed, cnt, answer, external, phase, n, dirty, deleted>>

Revert(p) ==
  /\ phase = "idle" /\ p \in trash
  /\ trash' = trash \ {p}
  /\ Refetch(RefreshOnDuplicates)
  /\ UNCHANGED <<fileless, removed, cnt, answer, external, phase, n, dirty, deleted>>

Refused ==
  /\ phase = "idle" /\ external
  /\ external' = FALSE
  /\ Refetch(RefreshOnRefusal)
  /\ UNCHANGED <<trash, fileless, removed, cnt, answer, phase, n, dirty, deleted>>

Elsewhere(p) ==
  /\ p \notin removed
  /\ trash' = IF p \in trash THEN trash \ {p} ELSE trash \cup {p}
  /\ external' = TRUE
  /\ dirty' = (phase = "open" \/ dirty)
  /\ UNCHANGED <<fileless, removed, cnt, answer, fetch, stale, phase, n, deleted>>

FileGone(p) ==
  /\ p \notin fileless
  /\ fileless' = fileless \cup {p}
  /\ UNCHANGED <<trash, removed, cnt, answer, fetch, stale, external, phase, n, dirty, deleted>>

Quiet == fetch = "none" /\ ~stale /\ ~external /\ phase # "ran"

Open ==
  /\ phase = "idle" /\ cnt > 0
  /\ phase' = "open" /\ n' = cnt /\ dirty' = ~Quiet
  /\ UNCHANGED <<trash, fileless, removed, cnt, answer, fetch, stale, external, deleted>>

Run ==
  /\ phase = "open"
  /\ phase' = "ran" /\ deleted' = trash
  /\ removed' = removed \cup trash /\ trash' = {}
  /\ UNCHANGED <<fileless, cnt, answer, fetch, stale, external, n, dirty>>

JobEnd ==
  /\ phase = "ran"
  /\ phase' = "idle" /\ dirty' = FALSE /\ fetch' = "sent" /\ stale' = TRUE
  /\ UNCHANGED <<trash, fileless, removed, cnt, answer, external, n, deleted>>

Next ==
  \/ Invalidate \/ Read \/ Land \/ Open \/ Run \/ JobEnd \/ Refused
  \/ \E p \in Photos : Toggle(p) \/ Purge(p) \/ Resolve(p) \/ Revert(p)
                       \/ Elsewhere(p) \/ FileGone(p)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ trash \subseteq Photos /\ removed \subseteq Photos /\ trash \cap removed = {}
  /\ cnt \in 0..Cardinality(Photos) /\ fetch \in {"none", "sent", "answered"}

CountMatchesTrash == Quiet => cnt = Cardinality(trash)

EmptyDeletesConfirmed == phase = "ran" /\ ~dirty => Cardinality(deleted) = n
=============================================================================
