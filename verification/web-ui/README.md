# web-ui

TLA+ models of the web app's UI state over server data: the photo editor's session and leave guard, the drafts of
values the server stores (`hooks/useServerDraft.ts`), the face dashboard's pending faces, the checklists saved on
every tick, a trashed photo taken out of a cached day list, the toasts with an Undo, the selection of a photo list
while the list changes, the photo viewer's slideshow and steps, a photo turned in the viewer, its live tags editor, Remove from tag with its Undo, the text of the search field, the
folder picker while drives come and go, and the row of memories on the Photos page behind its switch.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at aacc2621d with the web UI race fixes (fix/race-web-ui) applied; UndoToast,
UndoOrder, UndoLabel, CategoryUndo, ListSelection and SlideshowStep at ab639ef8a with their fixes applied;
FolderPicker at df1e6b4605 with the PR that offers the system drive; MemoriesStripSwitch at f6e798e64 with the fix of the PR that added it; ViewerSteps at fa7a8c8e7 with the coalesced step
addresses (fix/web-replacestate-play-abort) applied; SearchDraft and DraftSeqWholeValue with the PR that added them; TagLive and TagRemoveUndo with the PR that added them (feat/tag-interactions).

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

## FaceAnswers

Promises: an answer goes to the face the user sees (`AnswersWhatIsShown`), only to a face that is still in the list,
loaded and not on its way (`AnswersLiveFaces`), a confirm names each face after the person of its own group and never
"nobody" (`ConfirmsOwnPerson`), and an answer in the lightbox leaves the rest of the selection as it is
(`KeepsRestOfSelection`), and after an answer the lightbox moves on only to another face that is loaded and not on its
way, or closes (`MovesToLiveFace`). Faces 1, 2 and 3 are suggested as Anna, Peter and nobody.

| Action | Code |
|---|---|
| `Open(f)` | `useFaceLightbox.ts` `show(faceId)`: the lightbox opens on the face's own entry (`faceLightboxItems.ts`), by id |
| `Step` | the arrows and thumbnails go to the next loaded entry; a placeholder stops them (`lightboxNavigation.ts`) |
| `Look` | the user sees the face the lightbox now shows |
| `Load(f)` | a page of the list arrives (`onChangedIndex` requests the pages around the shown entry) |
| `Server(f)` | the server takes or refuses an answer; the face stops being pending |
| `Elsewhere(f)` | another tab answers a face |
| `Refresh` | the list is fetched again and the answered faces leave it |
| `BarAnswer(kind)` | `FaceAnswerBar.tsx` (buttons, `C`, `X`) through `extrasOf`: answerable only while `liveIds` holds the entry and the face is not pending; the face leaves the selection (`useFaceAnswers.ts`); the lightbox then shows `nextFaceItem` (`faceLightboxItems.ts`): the first later entry that is loaded and not pending, else the nearest earlier one, else it closes (`useFaceLightbox.ts` `onAnswer`) |
| `ConfirmSelection` | `confirmPlan.ts` plus `useSelectedFaceActions.confirm`: one request per person, faces without a suggested name stay selected |
| `Focus(f)` | the arrow keys or a click put the focus on a loaded face of the grid (`useFaceFocus.ts`) |
| `KeyAnswer(kind)` | `C` or `X` on the focused face (`useFaceKeys.ts`): ignored while the face is pending; the focus stays on the face until the refresh takes it out of the list |
| `ConfirmAllClick` | Confirm all on Anna's group (`useGroupLoads.ts`): notes the pending faces and, from then on, every face answered |
| `ConfirmAllLoad` | the pages of the group arrive, read from the server's list at that moment (`facesOf`) |
| `ConfirmAllSend` | one request for the loaded faces, without the pending faces and the faces noted since the click |

Every configuration sets the constants to TRUE but the one its mutation names.

| Config | Constant set to FALSE | Kind | Expected |
|---|---|---|---|
| FaceAnswers | none | current code | ok |
| FaceAnswersByIndex | ById | mutation: the place in the list instead of the face | AnswersWhatIsShown |
| FaceAnswersNoLiveCheck | CheckLive | mutation: no check that the face is still there | AnswersLiveFaces |
| FaceAnswersOneName | OwnGroup | mutation: one name for the whole selection | ConfirmsOwnPerson |
| FaceAnswersClearsSelection | KeepRest | mutation: an answer clears the selection | KeepsRestOfSelection |
| FaceAnswersKeyOnPending | KeyPendingCheck | mutation: `C` and `X` act on a pending face | AnswersLiveFaces |
| FaceAnswersConfirmAllStale | SkipAnswered | mutation: Confirm all sends faces answered since the click | AnswersLiveFaces |
| FaceAnswersNextPending | NextLive | mutation: after an answer the lightbox may move on to a face whose answer is on its way | MovesToLiveFace |

## SharedNameAnswers

Promises for the answers to one name another user shares (Faces > Suggestions): faces go to a person the user had before
only after they said it is the same person (`NamesOldOnlyWhenTold`); the page never asks about the person an earlier Yes
just made, also after an Undo, unless that answer was lost on the way (`AsksOnlyAboutOthers`); the card goes by a name
only while a face answered with it stands, so after Undo it is the card from before (`NameStands`); a face is in one request at a time
(`OneAnswerPerFace`); and a question is only about faces without an answer (`AsksAboutOpenFaces`). `old` is a person of
that name the user had before, `made` the one a Yes creates, `oma` another name they type.

| Action | Code |
|---|---|
| `ClickYes(F)` | `useSharedNames.ts` `accept`: opens the question when the list says the name is taken and no Yes for it is on its way (`isNaming`), otherwise `send` |
| `ClickNo(F)` | `reject` |
| `ClickName(F)` | `rename`: the question without a person to compare |
| `SamePerson`, `SomeoneElse`, `Cancel` | the buttons of `SharedNameDialog.tsx` (`dialog.samePerson`, `nameAs`, `cancel`); one typed name stands for all |
| `Send(i)` | `inTurn("shared-name-<id>")`: one answer per name at a time; `sendAccept` reads the person of an earlier Yes, or the one an undone Yes left (`peopleOf(namedNow)`), when its turn comes |
| `Serve(i)` | the server names the faces, makes the person, or refuses with `name_taken` |
| `Answer(i)` | the answer reaches the page: the person joins `namedNow` inside the turn (`Chosen` is the last of them), `name_taken` opens the question (`sharedNameQuestions.ts` `asking`) |
| `Fail(i)` | no answer; with `Lose` the server may have handled the request |
| `Undo(i)` | Undo in the toast of an answer (`onUndone` → `undo`): its person leaves `namedNow`; one that a Yes made stays on the server without faces, and is kept as `leftovers` (`left`) |
| `Refresh` | the list of shared names is fetched again and knows the person by now (`existing_person`) |

Every configuration sets the constants to TRUE but the one its mutation names.

| Config | Constant set to FALSE | Kind | Expected |
|---|---|---|---|
| SharedNameAnswers | none | current code | ok |
| SharedNameAnswersNoAsk | Ask | mutation: a taken name is used without a question | NamesOldOnlyWhenTold |
| SharedNameAnswersNoLine | InLine | mutation: the answers about a name go out side by side | AsksOnlyAboutOthers |
| SharedNameAnswersPersonAtClick | ReadAtSend | mutation: the person as known at the click | AsksOnlyAboutOthers |
| SharedNameAnswersAskUnderway | WaitForLine | mutation: asks also while a Yes for the name is on its way | AsksOnlyAboutOthers |
| SharedNameAnswersKeepsUndone | Forget | mutation: the card keeps the name of an undone answer | NameStands |
| SharedNameAnswersForgetsLeftover | KnowLeftover | mutation: the person an undone Yes made counts as one the user had before | AsksOnlyAboutOthers |

Last confirmed against the code with the PR that added it.

## NewNamesDot

Promises for the dot on Sharing that announces names from others: it shows while a name waits that the signed-in account
has never looked at (`NewNameShows`); names it has looked at are quiet, also after an answer, an Undo, or a share that
ended and started again, as long as no more than the kept number were seen since (`SeenNameIsQuiet`); and opening the
review always ends it (`LookingEnds`). Two accounts use the same browser.

| Action | Code |
|---|---|
| `Share(u)`, `End(u)`, `Arrive(u, n)`, `Answered(u, n)` | what the server suggests to an account: a name arrives, also again after an Undo or with new photos, and leaves when it is answered or the share ends |
| `Look` | Faces > Suggestions shows the names: `useNewNames.ts` `useNamesLookedAt` → `seenNames.ts` `markNamesSeen`; `Trimmed` keeps all that are shown, then earlier ones up to `KEPT_NAMES` |
| `SignIn(u)` | another account on the same browser |
| `Dot` | `useHasNewNames` |

| Config | Constant set to FALSE | Kind | Expected |
|---|---|---|---|
| NewNamesDot | none | current code | ok |
| NewNamesDotByShare | ByName | mutation: the share is remembered, not its names | NewNameShows |
| NewNamesDotOneForAll | PerAccount | mutation: one list for all accounts of the browser | NewNameShows |
| NewNamesDotOnlyLast | KeepEarlier | mutation: only the names shown last are remembered | SeenNameIsQuiet |
| NewNamesDotCutsShown | KeepShown | mutation: the limit also cuts names that are shown | LookingEnds |

Last confirmed against the code with the PR that added it.

## ChecklistSave

Promises: once nothing is in flight, the dialog shows what the server stores (`ShownIsStored`), and without a refusal
every tick the user made is stored (`TicksKept`; after a timeout, the list the dialog showed then plus the ticks since).
The checklists are an album's collections (`AlbumCollectionsModal.tsx`) and a person's groups (`PersonGroupsModal.tsx`),
both on `album/useChecklistSave.ts`.

| Action | Code |
|---|---|
| `Tick(c)` | `toggle(id)`: the list on screen changes; with `Fixed` it is sent by `Flush`, otherwise a PUT per tick |
| `Flush` | `next()` then `send()`: one PUT or read at a time; a PUT of the newest list while it differs from the stored one |
| `CreateStart`, `CreateDone` | `createAndFile`: `await createCollection.mutateAsync`, then `add(created.id)` to the list as it is then (`Fixed`), or to the list of the render it started in |
| `Apply(r)`, `Refuse(r)` | the server stores or refuses a PUT; with `Reorder` two PUTs are applied in any order |
| `Answer(r)` | the answer reaches the dialog: a refusal shows the stored list (`Fixed`) or the list before that tick, with `LatestOnly` only for the newest `mutate()` |
| `Timeout(r)` | `settleWithin` gives up after 30 seconds (`CanTimeout`): the stored list shows, the warning toast, and with `TimeoutRead` a read of the album or person is due |
| `LateAnswer(r)`, `Lose(r)` | the timed-out PUT answers after all, which with `LateRead` makes another read due; or its answer never comes (only if the server handled it before the timeout) |
| `ReadStart`, `ReadServe`, `ReadAnswer` | `read()`: the read goes out in the PUTs' queue, the server answers with its list, which becomes the stored list and, unless a tick came meanwhile (`ReadGuard`) or one not yet sent was on screen when it went out (`UnsentGuard`), the list on screen |

| Config | Coll | Reorder | LatestOnly | CreateRace | CanFail | Fixed | CanTimeout | TimeoutRead | LateRead | ReadGuard | UnsentGuard | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ChecklistSave | c1, c2 | TRUE | FALSE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| ChecklistSaveTimeout | c1 | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| ChecklistSaveNoTimeoutRead | c1 | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | mutation (the code before #3385) | ShownIsStored |
| ChecklistSaveNoLateRead | c1 | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | mutation: read only at the timeout | ShownIsStored |
| ChecklistSaveNoReadGuard | c1 | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | mutation: the read always replaces the list | TicksKept |
| ChecklistSaveNoUnsentGuard | c1 | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | mutation: a late answer's read drops a tick not yet sent | TicksKept |
| ChecklistSaveBothFail | c1, c2 | FALSE | TRUE | FALSE | TRUE | FALSE | FALSE | FALSE | FALSE | FALSE | TRUE | mutation (the code before 1.8.0) | ShownIsStored |
| ChecklistSaveReorder | c1, c2 | TRUE | TRUE | FALSE | FALSE | FALSE | FALSE | FALSE | FALSE | FALSE | TRUE | mutation (the code before 1.8.0) | TicksKept |
| ChecklistSaveCreate | c1, c2 | FALSE | TRUE | TRUE | FALSE | FALSE | FALSE | FALSE | FALSE | FALSE | TRUE | mutation (the code before 1.8.0) | TicksKept |

The timeout configurations use one collection: with two the state space grows past what CI checks in minutes. A read
that fails or itself times out is outside the model: the dialog then keeps the stored list until it is opened again. A
timed-out PUT whose answer never comes and that the server takes only after the read is the same case.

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

## UndoToast

Promises: every change a toast adds up can be undone for the toast's full time (`FullTime`), the toast stays while its
Undo has the keyboard focus (`FocusStays`), its number is the number of changes its Undo takes back
(`UndoesWhatItSays`), and every change of a clicked Undo is undone, or reported as failed or not confirmed
(`ClickSettles`), also when a request never answers.

| Action | Code |
|---|---|
| `Change(u)` | `successCounted` in `service/notifications/toast.ts`, with an `undo` (`u`) or without one (a select-all change) |
| `Tick`, `Expire`, `Faded` | Mantine's `NotificationContainer`: the auto-close timer, the exit transition, the element gone |
| `Focus`, `Blur` | `onHold` of `ToastWithUndo`: `autoClose` is false while the button has the focus |
| `Click` | `undoCounted` |
| `Answer(ok)` | the next request of `undoInTurn`; it may never come |
| `GiveUp` | `undoInTurn` 30 seconds after an undo was started: the app says it is not confirmed and starts the next one |

Bounds: 3 changes, a toast time of 2 units.

| Config | Differs in | Kind | Expected |
|---|---|---|---|
| UndoToast | | current code | ok |
| UndoToastNoRestart | Restart = FALSE | mutation (the code before 1.8.0) | FullTime |
| UndoToastExitClick | ExitClick = FALSE | mutation (the code before 1.8.0) | liveness (ClickSettles) |
| UndoToastStopAtFailure | GoOn = FALSE | mutation (the code before 1.8.0) | liveness (ClickSettles) |
| UndoToastWaitEver | Limit = FALSE | mutation (the code before 1.8.0) | liveness (ClickSettles) |
| UndoToastCountAll | CountAll = TRUE | mutation (the code before 1.8.0) | UndoesWhatItSays |
| UndoToastNoHold | HoldFocus = FALSE | mutation (the code before 1.8.0) | FocusStays |

The pointer over a toast is not modelled: Mantine stops its timer and starts it afresh when the pointer leaves.

## UndoOrder

Promises: once every request has answered, the photo is as the last click asked for, an Undo included
(`LastClickWins`), an Undo leaves stars alone that were given after the change it takes back (`NewerKept`), two requests
are never out together as long as they answer in time (`OneAtATime`), and every request goes out, also behind one that
was refused or never answers (`AllSettle`).

| Action | Code |
|---|---|
| `Set(v)` | favorite or unfavorite (`useSetFavoritePhotosMutation`); hidden, archived and public are the same with a rating of 0 or 1 |
| `Rate(r)` | the star row (`useSetPhotosRatingMutation`), in the same line as the favorites |
| `Undo(i)` | the toast's Undo of change `i`, when its answer named the photo as changed |
| `Send(i)` | `inTurn` (`api_client/inTurn.ts`): once the request ahead has answered, or `Limit` (30 seconds) after that one was sent |
| `Apply(i)`, `Refuse(i)` | `SetPhotosFavorite`, `SetPhotosRating` and `RestorePhotoRatings` (`edits.restore_ratings`) in `views/photos.py`; a favorite change gives any rating on the other side of the threshold (`Turned`), as the photo's history says (`metadata/FavoriteToggle`) |
| `Answer(i)`, `Lose(i)` | the answer reaches the app; the request never reaches the server and never answers |
| `Tick` | a unit of time: an answer takes less than `Limit` from when its request was sent |

Bounds: 4 requests (3 in UndoOrderWaitEver), stored ratings from -1 (rejected) to 1, a limit of 2 units.

| Config | Turn | Restore | Kind | Expected |
|---|---|---|---|---|
| UndoOrder | sent | guarded | current code | ok |
| UndoOrderConcurrent | none | guarded | mutation (the code before 1.8.0) | LastClickWins |
| UndoOrderOppositeFlag | sent | flag | mutation (the code before 1.8.0) | LastClickWins |
| UndoOrderOneNumber | sent | number | mutation (the code before 1.9.0 with ratings from the history) | LastClickWins |
| UndoOrderStarRow | sent | stars | mutation | LastClickWins |
| UndoOrderOverwrites | sent | always | mutation | NewerKept |
| UndoOrderWaitQueued | queued | guarded | mutation | LastClickWins |
| UndoOrderWaitEver | ever | guarded | mutation | liveness (AllSettle) |

A request that takes longer than 30 seconds and still lands does so after the next one; the model does not take that
late landing. Nor does it take a change of hidden, archived or public in another tab while an Undo is up: the Undo then
writes the value from before its own change. For favorites the server compares the rating first, so stars given in
another tab stay too, unless they are as many as the change gave. Each photo of a selection has its own `gave`: the
answer's `new_ratings`.

## UndoLabel

Promises: the Undo of a labelling never takes away a label given since (`NewerLabelKept`), and every clicked Undo
answers (`ClickAnswers`).

| Action | Code |
|---|---|
| `Label(fs, p)` | `POST /api/labelfaces` (`relabel_faces`), whose `previous` is what the toast's Undo holds |
| `Elsewhere(f, p)` | a label from another tab or client |
| `Click(i)` | `useRestoreFaceLabelsMutation`: `POST /api/restore-face-labels/` with `labelled_as` |
| `Restore(i)` | `restore_labels` in `api/faces/labels.py`, one transaction that holds the faces' rows; with `Checked` it skips a face whose person is not `labelled_as` |

| Config | Checked | Kind | Expected |
|---|---|---|---|
| UndoLabel | TRUE | current code | ok |
| UndoLabelUnchecked | FALSE | mutation (the code before 1.8.0) | NewerLabelKept |

A face labelled as the same person again by someone else counts as the same label, so an Undo takes it back.

## CategoryUndo

Promises: a category change the server took offers its Undo, wherever the user is by then (`ChangeOffersUndo`), the
answer of one Undo does not take another change's toast away (`ToastNotTaken`), and every request answers
(`AllAnswered`). Actions: `CategoryBadge.tsx`, named in the spec. The order on the server is `UndoOrder`'s.

| Config | PerCall | HideFirst | Kind | Expected |
|---|---|---|---|---|
| CategoryUndo | FALSE | FALSE | current code | ok |
| CategoryUndoPerCall | TRUE | TRUE | mutation (the code before 1.8.0) | ChangeOffersUndo |
| CategoryUndoHideFirst | FALSE | TRUE | mutation | ToastNotTaken |

## ListSelection

Promises: on a complete list the number in the selection bar is the number of photos an action reaches (`CountsShown`),
all of them on the list (`ActsOnShown`), also after Select all on a list that shows only the first photos it matches; a
photo left out of Select all stays left out, also while the list does not hold it (`LeftOutKept`), and a photo still on
the list is never unticked by a page that is loading (`TicksKept`).

| Action | Code |
|---|---|
| `Change(p)` | an Undo, another tab or a job takes the photo off the list or puts it back |
| `Refetch`, `Load` | a new `idx2hash`, with placeholders (`isTemp`) for pages not loaded yet, and those pages arriving; `followList` in `usePhotoListSelection.ts` and `listChanged` in `photoListSelection.ts` |
| `Tick(p)`, `Deselect` | `nextSelection` |
| `SelectAll` | `SelectionBar.tsx`: `selectAll` with the list's query, or `selectLoaded` without one; `AllBy` "list": `selectAllScope` in `PhotoListView.tsx` leaves the query out while the list is cut off (`CutOff`), and the changed scope ends a selection (`Ends`, `followList`) |

Bounds: 3 photos, of which a list shows the first 2. An action is compared with the photos the list matched when it was
fetched: a photo that starts to match later is reached by the query without having been counted.

| Config | Follow | AllBy | Kind | Expected |
|---|---|---|---|---|
| ListSelection | drop | list | current code | ok |
| ListSelectionKeep | keep | list | mutation (the code before 1.8.0) | ActsOnShown |
| ListSelectionAllByQuery | drop | query | mutation (the code before 1.8.0) | CountsShown |
| ListSelectionDropOut | dropout | list | mutation | LeftOutKept |
| ListSelectionEager | eager | list | mutation | TicksKept |

The server has its own check for a permanent delete of everything selected (409 `selection_changed`, `trash/`). A list
that still has placeholders keeps a photo that left it until every page has loaded.

## DraftSeq

Promises: the newest save settles the draft (`NewestSettles`), the value shown once everything answered is the stored
one (`CacheMatchesServer`), and the newest committed value is the one the server keeps (`LastDraftWins`).

| Action | Code |
|---|---|
| `Edit(v)` | `edit`/`update`: the draft is `v` |
| `Commit` | `commit()`: skipped when nothing runs and the draft equals the server's value; else a new `seq`, status `saving`, and `save(next, known)` queued behind the saves before it (`OneInFlight`) |
| `Apply(r)`, `Refuse(r)` | the server stores or refuses request `r`; with `Reorder` in any order the transport delivers them, with `OneInFlight` only once every earlier request has answered (or timed out after 30 s, `settleWithin`). With `DiffPatch` the request carries only what differs from its base, nothing when the draft equals it: the cache at commit time, or with `DiffAtSend` `known`, the value last answered by a save or a fetch when the request is sent |
| `Answer(r)` | `save()` resolves; `settled(seq)` is ignored unless `seq` is the state's (`SeqGuard`) |
| `Timeout(r)` | `settleWithin` gives up 30 seconds after the save was sent: the save settles as refused, the next one may go, the warning toasts, and with `TimeoutRefetch` `refreshAfterTimeout` reads the server again |
| `Lose(r)` | the answer of a timed-out request the server handled before the timeout never comes; a request it takes later answers late through `Answer(r)`, which runs the mutation's cache update and invalidation but settles nothing |
| `Refetch` | the invalidation each answer or timeout starts reads the server again |

| Config | Reorder | SeqGuard | OneInFlight | DiffPatch | DiffAtSend | TimeoutRefetch | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| DraftSeq | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| DraftSeqLastWins | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| DraftSeqWholeValue | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | current code: what the timeline shows (`useTimelineFilter.ts`) is saved as one value | ok |
| DraftSeqNoTimeoutRefetch | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | mutation (the code before #3385) | CacheMatchesServer |
| DraftSeqLastWinsConcurrent | TRUE | TRUE | FALSE | FALSE | FALSE | TRUE | mutation (the code before 1.8.0) | LastDraftWins |
| DraftSeqNoSeqGuard | TRUE | FALSE | TRUE | FALSE | FALSE | TRUE | mutation | NewestSettles |
| DraftSeqDiffPatch | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | mutation (a diff against the cache at commit time) | LastDraftWins |

A save that has not answered after 30 seconds is not aborted: the model lets the server take it later, after a newer
one, and `CacheMatchesServer` holds because its late answer reads the value again.

## DraftRebase

Promise: once the Settings page is saved, the server holds the newest value someone meant for each field: the page's
value for a field it edited, and the last write elsewhere for every other field.

| Action | Code |
|---|---|
| `Edit(k, v)` | `useUserSettingsDraft` `edit`: the first edit takes the stored profile as the draft's `base` (`draftReducer`) |
| `Elsewhere(k, v)` | another tab, the mobile app, the photo order or what the timeline shows PATCHes a field |
| `Save` | "Save changes": with `Rebase` the value shown is `rebaseFields(server, base, draft)` and the PATCH holds only the fields that differ from the stored profile; without it the whole copy |

| Config | Rebase | Kind | Expected |
|---|---|---|---|
| DraftRebase | TRUE | current code | ok |
| DraftRebaseWholeCopy | FALSE | mutation (the code before 1.8.0) | LatestWriteKept |

## OriginalLoad

Promise (user guide `viewing-photos.md`, "Zooming into the original"): the label on a zoomed photo is about the photo on screen and the last try (`LabelOfTheLastTry`), and it does not stay at "Loading" (`Settles`).

| Action | Code |
|---|---|
| `Next1` | `useOriginalImage.ts`: another `url`, or `retry` |
| `Load`, `Fail` | `image.onload`, `image.onerror`, which asks the server why (`probeMedia`) |
| `Answer` | the probe's answer: `driveaway` or `failed` |

| Config | OnlyLatest | Kind | Expected |
|---|---|---|---|
| OriginalLoad | TRUE | code | ok |
| OriginalLoadAnyAnswer | FALSE | mutation: an answer about a try that is over counts | LabelOfTheLastTry |

## ZoomSteps

Promise (user guide `viewing-photos.md`, "Zooming into the original"): the zoom bar's minus and plus step from the zoom on screen, and once nothing is left to commit the zoom is the last one asked for, by the wheel or by a step (`LastAskStays`); a wheel zoom is committed in the end (`Settles`).

| Action | Code |
|---|---|
| `Wheel` | `useLightboxGestures.ts` `onWheel`: `show` and the 150 ms `wheelTimer` |
| `Commit` | the `wheelTimer` firing: `commit(live.current)`, rendered with the layout effect that writes `zoom.view` to `live` |
| `Step` | `stepZoom` (the bar's minus and plus in `ResolutionChip.tsx`): `steppedScale` from `live.current`, then `commit` |

Bounds: the five zoom stops (100, 150, 200, 300 and 400 %). A pinch is left out: it commits only when the fingers lift, and the bar is outside the gesture area (`data-own-gesture`).

| Config | FromLive | Kind | Expected |
|---|---|---|---|
| ZoomSteps | TRUE | code | ok |
| ZoomStepsFromCommitted | FALSE | mutation: the step starts from the committed zoom | LastAskStays |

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
photo it slid in (`OneSwipeOnePhoto`), the address catching up never takes the viewer back (`NeverJumpsBack`), steps
without a pause between them (a held arrow key) write the address at most once (`OneWritePerBurst`; Safari throws on
more than 100 `history.replaceState` calls in 10 seconds), and in the end the address names the photo shown
(`AddressCatchesUp`).

| Action | Code |
|---|---|
| `Arrow(d)` | `goTo` in `Lightbox.tsx`, from a key, a button or the slideshow: the photo shows, it becomes `requested`, and `handleLightboxImageChange` schedules its address (`useStepAddress`, replacing a write still waiting) |
| `Swipe(d)`, `Settle` | `finishSwipe` in `useLightboxGestures.ts` |
| `Pause` | no step for `STEP_ADDRESS_DELAY_MS` (300 ms) |
| `Flush` | the timer of `useStepAddress` fires and navigates; the navigation writes `history.replaceState` at once |
| `Close` | `closeLightbox` in `usePhotoListLightbox.ts`, or the address losing its photo: the waiting write is cancelled; the viewer unmounts |
| `Commit` | the router reaches an address: `addressedImage` and `requested` in `Lightbox.tsx`, `lightboxOpen` in `usePhotoListLightbox.ts` |
| `Open(p)` | `showLightbox` |

| Config | Captured | Cancelled | LatestOnly | Coalesced | ClosedDropsStep | IgnoresOwnEcho | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| ViewerSteps | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| ViewerStepsSwipeOutlives | TRUE | FALSE | TRUE | FALSE | TRUE | FALSE | mutation (the code before 1.8.0) | StaysClosed |
| ViewerStepsSwipeFromShown | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | mutation | OneSwipeOnePhoto |
| ViewerStepsEveryAddress | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | mutation | NeverJumpsBack |
| ViewerStepsEveryStep | TRUE | TRUE | TRUE | FALSE | TRUE | FALSE | mutation (the code before 1.8.0) | OneWritePerBurst |
| ViewerStepsStepOutlivesClose | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | mutation | StaysClosed |
| ViewerStepsEchoJumps | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | mutation | NeverJumpsBack |

`ViewerStepsSwipeOutlives` leaves `OneWritePerBurst` out: the code before 1.8.0 breaks it at once, and the
configuration is about the swipe. `IgnoresOwnEcho` is what coalescing needs: a write that left before the next step
can reach the router after it, and without `requested` the viewer would take it for Back or a link.

`LatestOnly` is the router's: a navigation that a newer one replaced is never committed. The close is one step here; the
few milliseconds between it and the viewer's unmount are not modelled.

## EditorSession

Promises: leaving the editor keeps the work unless the user chose Discard (`NoSilentLoss`), and "saved" on screen is
what the server stores (`NotDirtyMeansStored`). Actions: `session.ts` and `EditorWorkspace.tsx` in
`packages/photo-editor/src`, `useEditorPersistence.ts` and `useEditorLeaveGuard.ts` in
`apps/frontend/src/components/editor/shell`, named in the spec.

| Config | Inert | SavedSent | AskWhenDirty | Kind | Expected |
|---|---|---|---|---|---|
| EditorSession | TRUE | TRUE | TRUE | current code | ok |
| EditorSessionNoAsk | TRUE | TRUE | FALSE | mutation | NoSilentLoss |
| EditorSessionNoInert | FALSE | TRUE | TRUE | mutation | NoSilentLoss |
| EditorSessionSavedCurrent | FALSE | FALSE | TRUE | mutation | NoSilentLoss |

## RotationPreview

Promises: when nothing is on its way, the viewer shows every turn the user made and the server took, once
(`ShowsEveryTurn`), a turn stays on screen at least until its request is settled (`TurnsLast`), and the viewer comes to
rest (`Settles`). Turns made elsewhere are only shown when the picture is loaded again, so `ShowsEveryTurn` counts the
user's own.

| Action | Code |
|---|---|
| `Click` | `rotate` in `usePhotoRotation.ts`, `photoTurns.turn` in `lightbox/photoTurns.ts`: a turn in step `"sent"`, one request, and the newest `thumbnail_revision` the app knows |
| `Turn(i)`, `Refuse(i)`, `OtherTab` | `POST /api/photosedit/rotate/`. Every new picture raises the photo's `thumbnail_revision` |
| `Rendered(i)`, `OtherRendered` | with `Lag`: the render after the turn (`render.rotate_thumbnails`), published only while no turn came since (`render_version`); the answer to a turn comes after its render |
| `Accepted(i)` | `send()` resolved: step `"taken"`; `load` asks for a new version of the picture (`imageCacheKey`) once no turn is `"sent"`. With `WaitPending`, an answer with `picture_pending` keeps the turn `"sent"` and asks for the photo as after `Lost` |
| `Refused(i)` | `turnFailure` says `refused` (a 4xx) or `failed` (a 5xx): the turn ends. After `failed` the app also asks for the photo, as after `Lost` |
| `Lost(i)` | no answer: the turn stays on screen, and `watch` asks for the photo at once and then after 1, 2, 4, 8, 15 and 30 seconds (`ASK_AGAIN_AFTER_MS`) |
| `AskNew(i)` | the answer has another `thumbnail_revision`: the turn ends and the picture loads again |
| `GiveUp(i)` | the last question was answered with the old revision: the server did not make the turn |
| `Fetch`, `Show` | the browser reads the address of the newest version once, and `onImageLoad` ends the turns in step `"loading"` |
| `Leave`, `Back` | the arrows of the viewer. The store is per photo and outlives the viewer |

RotationPreview was last confirmed against the code of #3297. `Lag` FALSE is the server
with the picture of each turn ready at once; the configs other than `RotationPreview` and
`RotationPreviewNoPendingWatch` keep it so.

| Config | Watch | OnlyLoaded | LatestOnly | Remember | TooLate | Lag | WaitPending | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|
| RotationPreview (2 clicks, another tab, a step away and back) | "minute" | TRUE | FALSE | TRUE | FALSE | TRUE | TRUE | current code | ok |
| RotationPreviewThree (3 clicks) | "minute" | TRUE | FALSE | TRUE | FALSE | FALSE | TRUE | current code | ok |
| RotationPreviewNoAsk | "no" | TRUE | FALSE | TRUE | FALSE | FALSE | TRUE | mutation (the code before 1.8.0) | ShowsEveryTurn |
| RotationPreviewAskOnce | "once" | TRUE | FALSE | TRUE | FALSE | FALSE | TRUE | mutation | ShowsEveryTurn |
| RotationPreviewEndsAll | "minute" | FALSE | FALSE | TRUE | FALSE | FALSE | TRUE | mutation (the code before 1.8.0) | TurnsLast |
| RotationPreviewLatestOnly | "minute" | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | mutation (the code before 1.8.0) | ShowsEveryTurn |
| RotationPreviewForgets | "minute" | TRUE | FALSE | FALSE | FALSE | FALSE | TRUE | mutation (the code before 1.8.0) | ShowsEveryTurn |
| RotationPreviewTooLate | "minute" | TRUE | FALSE | TRUE | TRUE | FALSE | TRUE | known residual | ShowsEveryTurn |
| RotationPreviewNoPendingWatch | "minute" | TRUE | FALSE | TRUE | FALSE | TRUE | FALSE | mutation (the code before #3297) | ShowsEveryTurn |

`RotationPreviewTooLate` is the residual: the answer to a turn is lost, and the server makes the turn, or can be reached
again, only after the minute of asking. The viewer then shows the photo as it was, until it is turned again or the page
is loaded again. Before 1.8.0 the angle on screen was one number: two quick turns could end as one, a turn whose answer
was lost was shown as not made, and a photo turned, left and opened again showed the picture from before the turn, which
the browser still had.

Not covered, and only for a moment: `ShowsEveryTurn` looks at rest, so a photo with an edit, whose turn is made in the
edit, can show one turn too many between two answers.

`RotationPreviewNoPendingWatch` is #3297: a turn made on another device while the picture of the user's own turn is
still being rendered. The server drops the user's picture, because a newer turn came, and answers before the newer one
is published; the viewer loaded the picture at once and kept the older one, without the user's turn. With a 54 MP photo
that a second device turned back 150 to 700 ms later, the viewer still showed the wrong picture 5 seconds later. Since
the fix the answer says `picture_pending`, and the viewer waits for the newer `thumbnail_revision` as after a lost
answer. A turn made elsewhere after the answer is still shown only when the picture is loaded again.

The slides beside the photo take the same version (`NeighbourMedia.tsx`), so a photo turned a moment ago swipes in as it
is. A thumbnail the server fails to render after a turn is rendered by a queued
repair (`derived/README.md`), and the old picture stays until it is loaded again.

## TagLive

Promises (user guide `photo-details.md`, "Tags"): a tag added or removed in the viewer goes to the photo it was made on
and to no other (`OnlyWhereMeant`), and once no change and no fetch is in flight the tags on screen are the server's
(`ShowsTheServer`): no change is lost when two are in flight, a refused one is taken back, an older fetch does not
land over an answer.

| Action | Code |
|---|---|
| `Click(n)` | `add` and `remove` in `lightbox/useLiveTags.ts`: ignored while a change for the same name is in flight; the photo id goes into the mutation's variables |
| `Step(p)` | the viewer's next photo; `TagsSection` is keyed by the photo |
| `Arrive(c, ok)` | `sendChange` in `usePhotoTagChangeMutation` (`useTagPhotosMutations.ts`): add creates an unknown tag first, remove treats 404 as done |
| `Settle(c)` | its `onSuccess` (`writePhotoTags`): `cancelQueries` of the photo's tags, `setQueryData` adds or drops the one tag in the list as it is then, and the photo's tags are invalidated so they are fetched again (`Refetch`); a refusal only ends the pending pill |
| `Fetch(p)`, `Land(p)` | `useFetchPhotoTagsQuery`; a photo whose tags are not loaded yet starts with its first fetch in flight |
| `Elsewhere(p, n)` | another tab or a scan changes the photo's tags; the viewer fetches them again |

| Config | Write | Cancel | Target | Refetch | Kind | Expected |
|---|---|---|---|---|---|---|
| TagLive | "change" | TRUE | "clicked" | TRUE | current code | ok |
| TagLiveWholeList | "list" | TRUE | "clicked" | FALSE | mutation | ShowsTheServer |
| TagLiveEarly | "early" | TRUE | "clicked" | TRUE | mutation | ShowsTheServer |
| TagLiveNoCancel | "change" | FALSE | "clicked" | FALSE | mutation | ShowsTheServer |
| TagLiveShownPhoto | "change" | TRUE | "shown" | TRUE | mutation | OnlyWhereMeant |
| TagLiveNoRefetch | "change" | TRUE | "clicked" | FALSE | mutation | ShowsTheServer |

TagLiveNoRefetch is the change answering while the photo's first load is in flight: `cancelQueries` stops it, the
answer is written into an empty list, and without the fetch afterwards the section stays empty.

Not covered: a tag renamed or deleted elsewhere while a change for it is in flight, and the one-photo order of an add of
a new name (create, then add) beyond its outcome.

## TagRemoveUndo

Promises (user guide `tags.md`, "Remove photos from a tag"): after Remove from tag the picked photos are off the tag's
page, also those that were only in a tag inside it (`GoneFromThePage`); Undo puts back exactly the links that were
taken off and leaves alone what changed elsewhere meanwhile (`UndoPutsBack`).

| Action | Code |
|---|---|
| `Remove(s)` | `tags/useRemoveFromTag.tsx` and `useRemoveFromTagMutation`: `POST /api/tags/<id>/remove/` with `include_descendants`; the answer's `removed` lists the links taken off |
| `Elsewhere(l)` | another tab, the phone or a scan |
| `Delete` | another tab deletes the tag inside, with its links |
| `StartUndo`, `PutBackOne(ok)`, `FinishUndo` | the toast's Undo, `usePutBackMutation`: `putBack` sends one `POST /api/tags/<tag>/add/` per tag of `removed` in turn; a 404 counts as done, a failure is kept and the next tag still goes; at the end `undoIncomplete` names the tags that failed; Select all has no Undo |

| Config | Inside | PutBack | OnFailure | Told | Kind | Expected |
|---|---|---|---|---|---|---|
| TagRemoveUndo | TRUE | "answer" | "continue" | TRUE | current code | ok |
| TagRemoveUndoTopOnly | FALSE | "answer" | "continue" | TRUE | mutation | GoneFromThePage |
| TagRemoveUndoPicked | TRUE | "picked" | "continue" | TRUE | mutation | UndoPutsBack |
| TagRemoveUndoStops | TRUE | "answer" | "stop" | TRUE | mutation | UndoPutsBack |
| TagRemoveUndoSilent | TRUE | "answer" | "continue" | FALSE | mutation | UndoPutsBack |

`UndoPutsBack` holds for the links of every tag the user was not told about.

Not covered: Select all, whose photos the server picks from the page's filter.

## SearchDraft

Promises (user guide `search.md`, "The search field"): what is typed into the header's search field stays until the
cross, a picked suggestion or a page with another search term that the field did not open (`TypedTextStays`); with
nothing typed since, the field shows the search term of the page, also after Back, Forward and a reload
(`FieldShowsThePage`).

| Action | Code |
|---|---|
| `Type(v)` | `HeaderSearch.tsx` `onChange`: `draft.type` |
| `Submit` | Enter, "Search for …", a recent or example search: `search()` sets the text and navigates with `ownTurn()` in the history entry's state |
| `Clear` | the cross on a search page: the field is empty, and the page without the words opens |
| `Pick` | a person, place, thing or album: the field is empty, and its page opens |
| `Foreign(v)` | a link, the palette or a filter opens a page; its entry has no turn |
| `Step(d)` | the browser's Back and Forward |
| `Arrive` | `useSearchDraft` sees the router's new location: `draftReducer` "arrive". The router always renders the newest entry, so a navigation replaced by another one never arrives |
| `Reload` | the tab loads again: the field starts with the page's term, and the turns go on above every earlier one (`performance.timeOrigin`) |

| Config | OwnRule | Kind | Expected |
|---|---|---|---|
| SearchDraft | awaited | current code | ok |
| SearchDraftNoOwnRule | none | mutation | TypedTextStays |
| SearchDraftMarked | marked | mutation | FieldShowsThePage |
| SearchDraftNewer | newer | mutation (the first version of the hook) | FieldShowsThePage |

## MemoriesStripSwitch

Promises: a user who turned off **Show memories above the timeline** gets no row of memories, and no memories
request, on the Photos page, not even while the profile loads (`OffAsksNothing`); once the page has the stored profile,
the row is there exactly when the switch is on (`FollowsTheSwitch`).

| Action | Code |
|---|---|
| `Save(v)` | Settings "Save changes" PATCHes `show_memories_in_timeline` (`InterfaceCard.tsx`); its merge with other writes is DraftRebase |
| `Load` | `useCurrentUserSelfDetailsQuery` answers: the first fetch, or the refetch a save starts |
| `Render` | `TimestampPhotos` in `routes/_protected/index.tsx` passes `<MemoriesStrip />` as the list's banner while `Shown`; a strip that mounts runs `useFetchMemoriesQuery` |

The switch starts on or off. A tab whose profile is older than another tab's save keeps the row until its refetch.

| Config | Eager | Kind | Expected |
|---|---|---|---|
| MemoriesStripSwitch | FALSE | current code | ok |
| MemoriesStripSwitchEager | TRUE | mutation (the PR's first version: shown unless the profile says off) | OffAsksNothing |

## FolderPicker

Promises: every connected drive ends up among the rows of the folder picker, the system drive included, and no
unplugged one stays there, whatever folder is saved (`EveryConnectedDriveIsOffered`); a folder that is there is not refused for good (`NoLastingRefusal`);
only a folder that was there is saved (`SavedWasThere`).

| Action | Code |
|---|---|
| `PlugOrUnplug(d)` | a drive comes or goes while the server runs and the dialog is open |
| `AskTops`, `TopsArrive` | `useTopFoldersQuery`, every `POLL_DRIVES_MS`; `top_folders()` in `api/photos/allowed_folders.py` looks the drives up for each request, and on Windows adds the system drive (`system_drive()` in `api/runtime/drives.py`); other places than before ask for every folder again |
| `AskListing`, `ListingArrives` | `useFolderListings` for the chosen folder; a refused one is asked for again every `POLL_DRIVES_MS` |
| `Choose(f)` | a click on a row of `DirectoryPicker` |
| `Save` | `normalize_scan_directory`, `normalize_library_folder`: `folder_problem` looks again |

Bounds: the home folder, a folder on the system drive outside it, 2 drives that change 3 times (2 in the mutations),
any saved folder.

| Config | Differs in | Kind | Expected |
|---|---|---|---|
| FolderPicker | | current code | ok |
| FolderPickerFrozenDrives | TopsAre = "frozen" | mutation | liveness (EveryConnectedDriveIsOffered) |
| FolderPickerSavedFolderOnly | TreeStartsAt = "saved" | mutation (the code before 1.8.0) | liveness (EveryConnectedDriveIsOffered) |
| FolderPickerRefusedOnce | AsksAgain = FALSE | mutation | liveness (NoLastingRefusal) |
| FolderPickerTrustsPicker | ChecksAtSave = FALSE | mutation | SavedWasThere |
| FolderPickerNoSystemDrive | OffersSystemDrive = FALSE | mutation (the code before 1.10.0) | liveness (EveryConnectedDriveIsOffered) |

A folder that was listed on a drive that came and went between two looks at the places is still shown as usable; saving
it says that the drive is not connected. A drive that goes after the save is the scan's business (`library_root_problem`).
The model has the system drive on every system; on macOS and Linux the code does not offer it (`system_drive()` answers
`None`), which is the `FolderPickerNoSystemDrive` configuration. Which folders of a place are closed is not modelled.

## MovieAutosave

The movie editor and the photo book editor share this machine (`videoeditor/persistence/autosave.ts`, `useAutosave.ts`;
the book wires it in `photobook/editor/useBookEditor.ts` and `bookSaver.ts` against `PUT /api/photo-books/<id>/`, whose
409 is `photo_book_moved_on`). The model names the movie; the book behaves the same.

Promises: when the movie editor says `saved` and no other tab saved the movie since, the server holds what is on screen
(`SavedMeansStored`); this tab never overwrites a movie another tab saved unless the user chose to keep this tab's
version or loaded the stored one first (`NoSilentOverwrite`); one save is in flight at a time (`OneInFlight`).

| Action | Code |
|---|---|
| `Edit` | `autosave.ts` `edit(draft)`: `autosaveReducer` `edited` |
| `Send` | the debounce timer, the retry timer or `flush()` call `send()`, which goes only when `canSend` (nothing in flight, no conflict, something unsaved) |
| `Accept` | `PUT /api/movies/<id>/` with `base_version` equal to the stored version stores the draft and answers the new version |
| `Refuse` | the same PUT with another `base_version`: 409 `movie_moved_on` naming the stored version |
| `Lose`, `LoseAfterStore` | the request or its answer is lost (`outcomeOfError` gives `network`), before or after the server stored it |
| `Answer` | `send()`'s `then`: `saved` takes the answered version as the new base and marks the revision that was sent as saved; `conflicted` stops autosaving; `failed` waits for the retry |
| `Other` | another tab saves the movie |
| `Replace` | the user keeps this tab's version: `replace()` makes the stored version the base and saves again |
| `Reload` | the user takes the stored version: the editor loads it and calls `reloaded(draft, version)` |

Bounds: 3 edits, 2 saves by another tab, the server's version up to 7.

| Config | SavedTakesLatest | AutoReplace | Kind | Expected |
|---|---|---|---|---|
| MovieAutosave | FALSE | FALSE | current code | ok |
| MovieAutosaveSavedTakesLatest | TRUE | FALSE | mutation | SavedMeansStored |
| MovieAutosaveAutoReplace | FALSE | TRUE | mutation | NoSilentOverwrite |

A save whose answer is lost after the server stored it leaves the base behind, so the next save gets a 409 against this
tab's own movie and the editor asks; keeping this tab's version is then right. Not modelled: the title, which is saved
with the document; the export, which flushes first.

Last confirmed against the code with the PR that added it.

## BookDrafts

The photo book editor holds three kinds of draft that the document does not have yet: the text box being typed in
(`photobook/canvas/TextEditor.tsx`, `textDraft.ts`), the photo being repositioned (`canvas/useModeCommit.ts`) and a
slider run (`toolbar/liveRun.ts`, open until 0.7 s after the release). Each registers with
`photobook/workspace/drafts.ts`; `settleDrafts()` (`useBookViewState.ts`) commits them all with `flushSync`, so the
document holds them when it returns. Undo (`useBookViewState.ts` `undo`) first calls `drafts.discard()`: the text and
the crop drop their pending change and that undo ends there; the slider run has no discard and is settled into the
history, then undone.

Promises: what is on screen when the user leaves the editor is what the autosave sends (`NothingTypedLost`); outside an
open draft the screen shows the document, also after undo (`ScreenIsDocument`); undo never leaves a committed step out
of both the undo and the redo list (`UndoKeepsSteps`).

| Action | Code |
|---|---|
| `Type` | a key in the text box, a drag of the crop or a slider step: the draft moves on, the document does not |
| `Commit` | blur, Enter, Esc or a click elsewhere (`textDraftChange`, `useRepositionCommit`); for a run the 0.7 s timer, a pointer press or another key |
| `Undo` | undo with no draft pending: one step back, the step goes to redo, the text box adjusts its draft to `item.text` |
| `Drop` | undo with a text or crop pending: `drafts.discard()` drops it, the history is not touched |
| `Leave` | `BookWorkspace.tsx`: the leave guard's `flush` calls `settleDrafts()` and then `autosave.flush()`; `useDraftsUnload.ts` settles on `beforeunload` |
| `Unmount` | each draft's effect cleanup commits into a document that is no longer saved |

Bounds: three drafts (a text, a crop, a slider run), 2 changes each.

| Config | SettleFirst | DraftFollows | DropFirst | Registered | Kind | Expected |
|---|---|---|---|---|---|---|
| BookDrafts | TRUE | TRUE | TRUE | all | current code | ok |
| BookDraftsFlushFirst | FALSE | TRUE | TRUE | all | mutation | NothingTypedLost |
| BookDraftsOwnDraft | TRUE | FALSE | TRUE | all | mutation | ScreenIsDocument |
| BookDraftsUndoCommits | TRUE | TRUE | FALSE | all | mutation | UndoKeepsSteps |
| BookDraftsRunUnregistered | TRUE | TRUE | TRUE | text, crop | mutation | NothingTypedLost |

Not modelled: the autosave itself (MovieAutosave), the font fit on open, which takes the fitted document as the saved
one when nothing else changed (`fitBaseline.ts`), and the drag store, whose live values are only drawn and are
committed in one `commands.change` on pointer up.

## PdfSaved

The photo book editor's PDF popover (`photobook/export/useDownloadPdf.ts`, `pdfFlow.ts`). After a download it says
"Saved ... Download again" from the run's state; `shownRun` shows the options instead as soon as the book, its title or
the choices differ from the source the file was made from, which `start` takes after `settleDrafts()`. Quality, bleed
and marks are stored in the browser (`StoredPdfChoices`); the part choice is editor state and starts on the whole book.

Promises: "Saved" stands only for the book and choices the file holds (`SavedIsCurrent`); a freshly opened editor
downloads the whole book until a part is picked (`FreshIsWhole`).

| Action | Code |
|---|---|
| `Edit` | any `commands` change or a rename |
| `Choose` | the part segmented control (`setChoices({ pages })`) |
| `Start` | `start()`: source from the settled document |
| `Finish` | the `finish` event carries that source into the `done` state |
| `Reopen` | the editor unmounts and mounts again: run and part choice are new |

Bounds: 3 edits.

| Config | CheckSource | ForgetPart | Kind | Expected |
|---|---|---|---|---|
| PdfSaved | TRUE | TRUE | current code | ok |
| PdfSavedStale | FALSE | TRUE | mutation | SavedIsCurrent |
| PdfSavedKeepPart | TRUE | FALSE | mutation | FreshIsWhole |

Not modelled: Cancel and failure, which leave no "Saved"; the stored choices, which are plain values.

Last confirmed against the code with the PR that added it.

## Needs no model

- **The caption draft** (`Description.tsx`) keeps what is typed and says when the saved caption changed elsewhere.
- **Timers that only hide something on screen**: the thumbnail strip, the pointer and the sleep hint of the wall
  display, the seek and video start notes, the leaving slide. Each restarts its one timer on every event and clears it
  on unmount.
- **Forms that are saved once as a whole**: the place editor, the roles of album members. The last save counts, and
  nobody types into two of them at once. The dialogs of public links are `sharing/LinkWrites`.
- **Folders left out of the library** (`ExcludeSubfoldersModal.tsx`) are sent as the whole list, so of two tabs the last
  save counts. Nothing is deleted: a folder that is back in the list is read by the next scan.
- **Adding photos to a tag or album from the selection** only adds.
- **Display preferences in `localStorage`** are one value per key, and a second tab shows its own until it is loaded
  again.
- **Recent searches** (`recentSearches.ts`) are read again from `localStorage` right before each write, in one step. Two
  tabs writing at the same moment lose one entry of a list of five.
- **Support prompts and the consent table** show what the server answers and store one row per click.
- **✓ and ✕ under a suggested name in a photo's People section** (`PersonDetailComponent.tsx`) answer one face. Both
  buttons go away at the first click and come back only when the server refuses it, so the face gets one answer and the
  dashboard's pending set (FacePending, FaceAnswers) has nothing to track here. The face's next state comes from the
  photo's people, refreshed after the answer (`faceListCache.ts`).
