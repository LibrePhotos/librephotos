---
title: "Server state under overlapping requests"
description: "How the web app keeps mutations, drafts and cached lists right when requests overlap"
sidebar_position: 3
---

<Since version="1.8.0" />

A click can send a request before the one before it has answered. These rules keep the screen and the server in
agreement when that happens. The models that check them are in `verification/web-ui/` (see
[Formal verification](../formal-verification.md)).

## Per-request callbacks: `settleEach`

React Query 5 runs the callbacks passed to `mutate(variables, { onSuccess, onError })` only for the newest call of
that `useMutation`: a second call before the first answered drops the first call's callbacks. Work that must happen
for every request goes in the hook's own `onSuccess`/`onSettled`, or through `settleEach(mutateAsync, variables,
{ onSuccess, onError })` from `src/api_client/settleEach.ts`, which settles each request's promise on its own and
never leaves a rejection unhandled. The QueryClient still reports a failure once.

It is used where requests overlap by design:

- the face dashboard (`useFaceActions`, `useSelectedFaceActions`): every face whose request answered loses its pending
  state, and the faces a toolbar action took leave the selection, also when another action went out before it
  answered;
- the viewer's trash (`usePhotoActions`): the viewer steps past every trashed photo;
- the photo list's display preferences (`usePhotoListPreferences`), whose save promise always settles.

## Checklists saved on every tick: `useChecklistSave`

An album's collections and a person's groups are checklists saved on every tick
(`components/album/useChecklistSave.ts`). One PUT is in flight at a time, of the newest list; when it answers and
the list changed meanwhile, the newest list is sent next. A refused PUT shows the last stored list again. **Add**
files the new collection or group into the list as it is when the create answers, not as it was when Add was
clicked. Two PUTs can therefore never reach the server out of order.

## A trash while a list loads

`applyTrashToggleToGrids` (`src/api_client/photos/removeFromDateAlbums.ts`) takes a trashed photo out of the cached
day lists in place. A day list that is being fetched at that moment is fetched again with `cancelRefetch`: React
Query drops the running fetch's answer, which the server may have read before the trash, and reads the list again.

## Drafts of server values: `useServerDraft`

`hooks/useServerDraft.ts` holds a draft over a value the server stores (site settings, user settings, photo list
preferences, first-time setup):

- **One save at a time.** `commit()` queues its `save()` behind the saves before it, so the server stores the values
  in the order they were committed. Only the newest save settles the draft.
- **Rebase.** The draft keeps the server value it started from (`base`). With the `rebase` option the value shown is
  the server's current value with the edited fields on top; `rebaseFields(server, base, draft)` does that for an
  object field by field. The Settings page (`useUserSettingsDraft`) uses it and sends only the fields that differ
  from the stored profile, so **Save changes** never reverts a field another tab, the mobile app, the photo order or
  the timeline's default filter changed after the first edit.
- `save(value, stored)` gets the server value of the commit, for a patch of the changed fields.

## The caption editor

`components/lightbox/Description.tsx` keeps a typed draft when the saved caption changes (another tab, a caption
job, the server merging captions under its lock, see [Captions under concurrent writes](../backend/caption-writes.md))
and shows **The caption was changed somewhere else while you edited it.** with **Use that caption**. An open editor
whose text was not changed follows the saved caption.
