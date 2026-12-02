# web-ui

TLA+ models of the web app's UI state over server data: the photo editor's session and leave guard, the drafts of
values the server stores (`hooks/useServerDraft.ts`), the face dashboard's pending faces, the checklists saved on
every tick, a trashed photo taken out of a cached day list, and the photo viewer's slideshow and steps.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at aacc2621d with the web UI race fixes (fix/race-web-ui) applied;
SlideshowStep and ViewerSteps at ab639ef8a with their fixes applied.

## FacePending

Promise: once no request of a face is in flight, a face shown on the tab has its buttons (is not pending).

| Action | Code |
|---|---|
| `Act(f)` | `useFaceActions.ts` `track([f])` marks the face pending; the request goes out through `settleEach(mutateAsync, ...)` (`useFaceActions.ts`, `useSelectedFaceActions.ts`) |
| `Server(i)` | the server takes or refuses request `i` |
| `Notify(i)` | the answer reaches the hook: the mutation's own `onSuccess` (`applyFaceEdits`) runs, then the request's settle callback; with `LatestOnly` only for the newest `mutate()` of the hook (React Query's `MutationObserver` keeps the newest call's options) |
| `Reappear(f)` | a face labelled to another person on the same tab comes back after the refresh |

| Config | LatestOnly | Kind | Expected |
|---|---|---|---|
| FacePending | FALSE | current code | ok |
| FacePendingMutateOptions | TRUE | mutation (the code before 1.8.0) | ShownFacesActionable |

## ChecklistSave

Promises: once nothing is in flight, the dialog shows what the server stores (`ShownIsStored`), and without a refusal
every tick the user made is stored (`TicksKept`). The checklists are an album's collections
(`AlbumCollectionsModal.tsx`) and a person's groups (`PersonGroupsModal.tsx`), both on `album/useChecklistSave.ts`.

| Action | Code |
|---|---|
| `Tick(c)` | `toggle(id)`: the list on screen changes; with `Fixed` it is sent by `Flush`, otherwise a PUT per tick |
| `Flush` | `flush()`: one PUT at a time, of the newest list, while it differs from the stored one |
| `CreateStart`, `CreateDone` | `createAndFile`: `await createCollection.mutateAsync`, then `add(created.id)` to the list as it is then (`Fixed`), or to the list of the render it started in |
| `Apply(r)`, `Refuse(r)` | the server stores or refuses a PUT; with `Reorder` two PUTs are applied in any order |
| `Answer(r)` | the answer reaches the dialog: a refusal shows the stored list (`Fixed`) or the list before that tick, with `LatestOnly` only for the newest `mutate()` |

| Config | Reorder | LatestOnly | CreateRace | CanFail | Fixed | Kind | Expected |
|---|---|---|---|---|---|---|---|
| ChecklistSave | TRUE | FALSE | TRUE | TRUE | TRUE | current code | ok |
| ChecklistSaveBothFail | FALSE | TRUE | FALSE | TRUE | FALSE | mutation (the code before 1.8.0) | ShownIsStored |
| ChecklistSaveReorder | TRUE | TRUE | FALSE | FALSE | FALSE | mutation (the code before 1.8.0) | TicksKept |
| ChecklistSaveCreate | FALSE | TRUE | TRUE | FALSE | FALSE | mutation (the code before 1.8.0) | TicksKept |

## TrashListPatch

Promise: with nothing running and nothing marked stale, a cached day list shows what the server holds.

| Action | Code |
|---|---|
| `Invalidate` | anything that refreshes every grid (`invalidatePhotoLists`, window focus): the active list refetches |
| `Read`, `Land` | the server answers the fetch with the photos as they are then; the answer reaches the cache |
| `TrashSend`, `TrashCommit` | the trash request; the server trashes the photo |
| `TrashDone` | `applyTrashToggleToGrids` (`removeFromDateAlbums.ts`): the photo leaves the cached list in place; with `Fixed` a list that is fetching is refetched with `cancelRefetch`, so the running fetch's answer is dropped |

| Config | Fixed | Kind | Expected |
|---|---|---|---|
| TrashListPatch | TRUE | current code | ok |
| TrashListPatchNoRefetch | FALSE | mutation (the code before 1.8.0) | ListMatchesServer |

## DraftSeq

Promises: the newest save settles the draft (`NewestSettles`), the value shown once everything answered is the stored
one (`CacheMatchesServer`), and the newest committed value is the one the server keeps (`LastDraftWins`).

| Action | Code |
|---|---|
| `Edit(v)` | `edit`/`update`: the draft is `v` |
| `Commit` | `commit()`: skipped when nothing runs and the draft equals the server's value; else a new `seq`, status `saving`, and `save(next, known)` queued behind the saves before it (`OneInFlight`) |
| `Apply(r)`, `Refuse(r)` | the server stores or refuses request `r`; with `Reorder` in any order the transport delivers them, with `OneInFlight` only once every earlier request has answered (or timed out after 30 s, `settleWithin`). With `DiffPatch` the request carries only what differs from its base, nothing when the draft equals it: the cache at commit time, or with `DiffAtSend` `known`, the value last answered by a save or a fetch when the request is sent |
| `Answer(r)` | `save()` resolves; `settled(seq)` is ignored unless `seq` is the state's (`SeqGuard`) |
| `Refetch` | the invalidation each answer starts reads the server again |

| Config | Reorder | SeqGuard | OneInFlight | DiffPatch | DiffAtSend | Kind | Expected |
|---|---|---|---|---|---|---|---|
| DraftSeq | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| DraftSeqLastWins | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| DraftSeqLastWinsConcurrent | TRUE | TRUE | FALSE | FALSE | FALSE | mutation (the code before 1.8.0) | LastDraftWins |
| DraftSeqNoSeqGuard | TRUE | FALSE | TRUE | FALSE | FALSE | mutation | NewestSettles |
| DraftSeqDiffPatch | TRUE | TRUE | TRUE | TRUE | FALSE | mutation (a diff against the cache at commit time) | LastDraftWins |

A save that has not answered after 30 seconds counts as refused and lets the next one go (`settleWithin`); the request itself is not aborted, so one that still lands later can be applied after a newer one. The model does not take that late landing.

## DraftRebase

Promise: once the Settings page is saved, the server holds the newest value someone meant for each field: the page's
value for a field it edited, and the last write elsewhere for every other field.

| Action | Code |
|---|---|
| `Edit(k, v)` | `useUserSettingsDraft` `edit`: the first edit takes the stored profile as the draft's `base` (`draftReducer`) |
| `Elsewhere(k, v)` | another tab, the mobile app, the photo order or the timeline's default filter PATCHes a field |
| `Save` | "Save changes": with `Rebase` the value shown is `rebaseFields(server, base, draft)` and the PATCH holds only the fields that differ from the stored profile; without it the whole copy |

| Config | Rebase | Kind | Expected |
|---|---|---|---|
| DraftRebase | TRUE | current code | ok |
| DraftRebaseWholeCopy | FALSE | mutation (the code before 1.8.0) | LatestWriteKept |

## SlideshowStep

Promises: a photo's time does not run while it is still loading, up to the longest wait (`PhotosAreSeen`), the
slideshow does not leave a video that is playing (`VideosPlayOut`), it stops by itself only after the last item
(`StopsAtTheEnd`), and while it runs it leaves every item (`MovesOn`).

| Action | Code |
|---|---|
| `Tick`, `Step` | the interval of `lightbox/useSlideshow.ts` and its `due` effect |
| `Seen` | `onSettled`: the main photo of `MediaDisplay` has loaded or failed |
| `Play`, `Blocked`, `End` | `onPlaying`, `onUnplayable` (`VideoPlayer`, `useAutoplay`) and `onEnded` of the main video |
| `Page` | the grid loads the next page; until then the next tile is a placeholder (`neighbourLoading`) |
| `Toggle`, `Hold`, `Arrow` | S, the modes of `useViewerMode` that hold the slideshow, the keys |

Bounds: 3 items, photos and videos in every mix, 1 to 3 of them loaded, a photo's time and the longest wait of 2 units.

| Config | Differs in | Kind | Expected |
|---|---|---|---|
| SlideshowStep | | current code | ok |
| SlideshowStepNoPhotoWait | WaitPhoto = FALSE | mutation (the code before 1.8.0) | PhotosAreSeen |
| SlideshowStepNoPageWait | WaitPage = FALSE | mutation (the code before 1.8.0) | StopsAtTheEnd |
| SlideshowStepForgetsEnd | Remember = FALSE | mutation (the code before 1.8.0) | liveness (MovesOn) |
| SlideshowStepBlocked | Moves = FALSE | mutation (the code before 1.8.0) | liveness (MovesOn) |
| SlideshowStepCutsReplay | Again = FALSE | mutation (the code before 1.8.0) | VideosPlayOut |

`MovesOn` assumes that a page that is asked for arrives, that a video that plays ends, and that one that does not start
says so: a video whose download stalls without an error is waited for, as is one the user paused. A hidden tab slows
the browser's timers down, which is a slower `Tick`.

## ViewerSteps

Promises: a viewer that was closed opens again only when the user opens a photo (`StaysClosed`), a swipe goes to the
photo it slid in (`OneSwipeOnePhoto`), the address catching up never takes the viewer back (`NeverJumpsBack`), and in
the end the address names the photo shown (`AddressCatchesUp`).

| Action | Code |
|---|---|
| `Arrow(d)` | `goTo` in `Lightbox.tsx`, from a key, a button or the slideshow: the photo shows, and `handleLightboxImageChange` navigates to its address |
| `Swipe(d)`, `Settle` | `finishSwipe` in `useLightboxGestures.ts` |
| `Close` | `closeLightbox` in `usePhotoListLightbox.ts`; the viewer unmounts |
| `Commit` | the router reaches an address: `addressedImage` in `Lightbox.tsx`, `lightboxOpen` in `usePhotoListLightbox.ts` |
| `Open(p)` | `showLightbox` |

| Config | Captured | Cancelled | LatestOnly | Kind | Expected |
|---|---|---|---|---|---|
| ViewerSteps | TRUE | TRUE | TRUE | current code | ok |
| ViewerStepsSwipeOutlives | TRUE | FALSE | TRUE | mutation (the code before 1.8.0) | StaysClosed |
| ViewerStepsSwipeFromShown | FALSE | TRUE | TRUE | mutation | OneSwipeOnePhoto |
| ViewerStepsEveryAddress | TRUE | TRUE | FALSE | mutation | NeverJumpsBack |

`LatestOnly` is the router's: a navigation that a newer one replaced is never committed. The close is one step here; the
few milliseconds between it and the viewer's unmount are not modelled.

## EditorSession

Promises: leaving the editor keeps the work unless the user chose Discard (`NoSilentLoss`), and "saved" on screen is
what the server stores (`NotDirtyMeansStored`). Actions: `session.ts`, `useEditorPersistence.ts`,
`useEditorLeaveGuard.ts` and `EditorWorkspace.tsx`, named in the spec.

| Config | Inert | SavedSent | AskWhenDirty | Kind | Expected |
|---|---|---|---|---|---|
| EditorSession | TRUE | TRUE | TRUE | current code | ok |
| EditorSessionNoAsk | TRUE | TRUE | FALSE | mutation | NoSilentLoss |
| EditorSessionNoInert | FALSE | TRUE | TRUE | mutation | NoSilentLoss |
| EditorSessionSavedCurrent | FALSE | FALSE | TRUE | mutation | NoSilentLoss |

Not modelled: the caption draft (`Description.tsx`, which keeps a typed draft and says when the saved caption changed
elsewhere), undo toasts, the viewer's rotation preview, and the timers that only hide something on screen: the thumbnail
strip, the pointer and the sleep hint of the wall display, the seek and video start notes, the leaving slide. Each of
those restarts its one timer on every event and clears it on unmount.
