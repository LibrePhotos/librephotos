---
title: "Upload"
description: "How to uploading photos works as a developer"
sidebar_position: 1
---

### How does it work?

It uses the [endpoints](/docs/development/contribution/backend/upload) of the backend to upload the files in chunks. The steps are:

- Only show the upload icon if upload is enabled in admin area
- Even then, if the logged in user has no scan directory, the icon stays disabled (greyed out, with a "Scan directory not configured - contact administrator" tooltip), and files dragged onto the window show "Uploading is not set up yet" and are not uploaded when dropped. The backend enforces the same rule and answers `complete` with a 400 when the user's scan directory is unset or does not exist on disk
- Check if file is on the server by using the `exists` endpoint.
- If it is, don't upload it
- If it isn't, upload it with the `upload` endpoint
- If the upload is complete, call the `complete` endpoint

The frontend never triggers a scan itself. While the backend handles `complete`, it queues a chain of background tasks for that one file: `handle_new_image`, caption generation, geolocation, adding the location to the album dates and face extraction. Duplicates are skipped — the endpoint answers with "Photo duplicated. No new import performed." and no chain is queued. Once the last file is done, the client only invalidates its cached queries (recently added photos, date albums, the "Not in an album" list, count stats, photo month count and storage stats).

<Since version="1.4.0" /> An upload can go into one of the user's albums (#612). `useUploadQueue().start(files, album)` gives every queued item that album: the album page's **Upload to this album…** item and its empty state call it through `useAlbumUpload`, and the album page names its album to the window-wide `UploadDropTarget` through `useRegisterDropAlbum`, so a drop there goes into the album too (a locked album's page only says the files go to the library). The queue sends `album_id` with `complete`; when the server refuses the album (`album_locked`, `album_not_found`), it completes the same upload again without it and marks the row *library only*. A file `exists` already knows is added with one `PATCH /api/albums/user/edit/<id>/` per album once the queue drains, using the `photo_id` that `exists` answered. The card names the album and links to it, and the album's grid, its card and the "Not in an album" list are refreshed at the end and once more a little later, after the server's import chain has filed the last files.

<Since version="1.7.0" /> `UploadDropTarget` wraps the whole app, so its root `div` carries no `role`, `tabIndex` or `aria-*`. react-dropzone's `getRootProps` gives the root `role="presentation"`, and `aria-disabled="true"` when `disabled` is set (uploads off, `allow_upload` false, as on a view-only demo); the component overrides both with `undefined`. Up to 1.6.0 that `aria-disabled` made screen readers treat every page as disabled content and made Playwright refuse to click anything without `force: true`. With uploads off the root has no drag handlers, but react-dropzone's document listeners still keep a dropped file from opening in the tab.

:::note
<Since version="1.8.0" /> The queue is one store per tab (`uploadQueueStore` in `components/upload/uploadQueueStore.ts`), not state of the `UploadProvider`. The provider sits in the protected app shell, which unmounts when the user opens a page outside it, such as their public photos, while the worker goes on sending chunks. Coming back mounted a new, empty queue, so the progress card was gone, and logging out or closing the tab no longer asked first. Now the worker, every `UploadProvider`, the logout guard (`useLogoutGuard`, also on public pages) and the tab-close guard read the same store; `askBeforeLeavingWhileUploading()` in `index.tsx` adds the `beforeunload` listener while the queue runs and removes it when the queue drains. Tests pass their own store to `useUploadQueue(store)` and `useLogoutGuard(logout, store)`.

<Since version="1.8.0" /> The store belongs to one signed-in user. `api_client/session.ts` calls its `onSessionBoundary` listeners when a session ends (`beginLogout`, `expireSession`) and when someone signs in (`beginSession`, from `useLoginMutation`); `clearAtSessionBoundary()` in `index.tsx` answers with `endSession()`, which empties the queue and starts a new queue session. A worker remembers the queue session it started in (`fenceFor`): once that session ended, it treats the file in flight as cancelled, sends no further request and changes nothing in the store. So a tab that gets a new user without a page load ("Leave site?" answered with Stay, or the in-app sign-in after the shell's redirect to `/login`) never shows the previous user's files, and Retry cannot send them with the next user's session.

<Since version="1.8.0" /> Tabs of one browser share the cookies, so a sign-in or logout in another tab changes the session of this tab's uploads without a boundary here. Up to 1.7.0 the tab went on uploading the previous user's queued files with the next user's cookies, and they landed in that user's library.

A session belongs to a user: the `user_id` claim of its tokens, read without checking the signature (`userIdFromAccessToken`; this is a guard between tabs of one browser, the server still decides). Only another user, or no user, counts as a change. A password change renews the session for the same user (`renew_session` writes new cookies), and a sign-in as the same user in another tab gives new tokens too; neither stops an upload or reloads a tab. Two things stop the uploads on a change:

- `beginLogout` and `expireSession` post `{ user: null }`, and `beginSession` posts `{ user }` with the user of the new refresh token, on the `librephotos-session` `BroadcastChannel`. `followOtherTabs()` in `index.tsx` remembers the user the page loaded with and listens there; `sessionChangedElsewhere(user)` does nothing for the user the tab shows, and for anyone else, or nobody, calls the `onSessionBoundary` listeners (so `endSession()` empties the queue and fences the worker) and reloads the page, which then shows the login page or the new user's library. A tab does not hear its own messages.
- A message can be missed (a frozen background tab, a browser without `BroadcastChannel`), so each request checks too. The store records the refresh cookie's user when the first file of a queue session is added (`owner()`). Before every `exists`, chunk and `complete` request the worker's fence compares it with the refresh cookie's user now; on a difference it ends the queue session and calls `sessionChangedElsewhere()`, and the request is not sent. The requests also go through `forUser(apiClient, owner)` from `@librephotos/api-client`: the transport compares the owner with the `user_id` of the access token it puts in the `Authorization` header, which the server reads before the `jwt` cookie, and rejects with a 401 `ApiError` (`sessionEnded`) without sending when they differ. It reads no token more than any other request.

The model is `UploadQueueOwner` in `verification/web-core/`.

<Since version="1.8.0" /> When the server refuses the album of an upload and the user cancels meanwhile, the queue sends no second, library-only `complete`: the file ends as cancelled. Up to 1.7.0 the second completion was still sent and made the photo.

`GET /api/scanuploadedphotos` still exists on the backend, but it is only an alias of the same view as `/api/fullscanphotos` and nothing in the web frontend calls it.
:::

<Since version="1.9.0" /> The header shows `BackupEntry` (`components/devices`): `ChunkedUploadButton`, the file picker, in the phone layout and on touch-only devices, and `PhoneBackupButton` everywhere else. That one opens `/devices`, where `PhoneBackupCard` shows how to back up a phone.
