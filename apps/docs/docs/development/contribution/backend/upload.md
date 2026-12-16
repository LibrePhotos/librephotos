---
title: "Upload"
description: "How to uploading photos works as a developer"
sidebar_position: 3
---

## Endpoints:

### `GET /api/exists/<hash>`

Checks if a file exists on the server.
The hash is calculated by `md5 + user_id`

Answers `{"exists": true, "photo_id": "<uuid>"}` for a file you already have, and `{"exists": false, "photo_id": null}` otherwise; only your own photos count. The `photo_id` lets a client add a file it already has to the album it is uploading into. <Since version="1.4.0" /> Older servers send only `exists`.

#### Headers:

- `Authorization` - `Bearer <token>`

### `POST /api/upload/`

Uploads a file in chunks.
On the first chunk leave `upload_id` empty, you will get a response with the `upload_id` in the body, which you need to send with the next chunk

#### Form Data:

- `file` - The chunk of the file, name is blob
- `upload_id` - The id of the upload
- `offset` - The byte offset of the chunk (sent by the web client, but ignored by the server — see the note below)
- `md5` - The md5 hash of the chunk (not used yet, you can leave it empty)

#### Headers:

- `Content-Type` - `multipart/form-data`
- `Authorization` - `Bearer <access token>` (or `Cookie` - `jwt=<access token>` as a fallback)
- `Content-Range` - `bytes <start>-<end>/<total>`

The server derives the chunk position from the `Content-Range` header only, not from the `offset` form field. If the header is omitted it assumes the chunk starts at byte 0, so any upload of more than one chunk must send `Content-Range` or the second chunk fails with `400 "Offsets do not match"`. The response body returns the server's authoritative `offset` (alongside `upload_id` and `expires`); use it as the start of the next chunk. <Since version="1.7.0" /> An upload expires `CHUNKED_UPLOAD_EXPIRATION_DELTA` (a day) after its last chunk or completion attempt, and both endpoints answer `410 "Upload has expired"` after that; up to 1.6.0 it expired a day after its first chunk and completion did not check it. Two chunks sent for the same offset at once are written once: the second answers `400 "Offsets do not match"`. <Since version="1.8.0" /> A chunk's new offset is committed in the same transaction as its bytes are written (`write_next_chunk`), so a request that fails or whose web process is killed mid-write leaves the offset where it was, and the client sends that chunk again. Up to 1.7.0 the offset moved before the write, so a kill in between left a hole below it: every retry of the chunk answered `"Offsets do not match"` and the completion failed the md5 check for good.

### `POST /api/upload/complete/`

Assembles the uploaded chunks into a single file and imports it.

#### Form Data:

- `upload_id` - The id of the upload
- `md5` - Just the md5 hash of whole file
- `filename` - The original filename
- `device_created_at` (optional) - When the device says the photo was taken, used as its date only when the file carries none (screenshots, images saved from messengers). <Since version="1.9.0" /> That includes a photo dated by the modified time of the file on the server, which is the time of the upload. Epoch milliseconds (an integer of at least 11 digits) or ISO 8601. An ISO value keeps its wall-clock time: `2025-10-11T21:30:00-07:00` is stored as 21:30 on 11 October, like a camera's local `DateTimeOriginal`.
- `device_modified_at` (optional) - The same, used when `device_created_at` is missing or unusable. <Since version="1.9.0" /> The web app sends the modified time of the file here.
- `album_id` (optional) - <Since version="1.4.0" /> One of your own albums to add the photo to. It is checked before the file is saved: an id that is not one of your albums (someone else's, or deleted) answers `400` with code `album_not_found`, a locked album `400` with code `album_locked`, and a value that is not an id `400` with code `invalid`, in the API's [error format](../../../user-guide/api-authentication.md#error-responses) (`field` is `album_id`). The staged upload is kept after such a refusal, so the same `upload_id` can be completed again without `album_id` to put the file in the library only.
- `device_tz_offset` (optional) - The device's UTC offset in minutes east of UTC at that moment (`-420` for UTC-7; the opposite sign of JavaScript's `getTimezoneOffset()`). Epoch milliseconds carry no time zone: they are shown at this offset, or in the owner's default time zone when it is not sent.

A shorter number or a value that does not parse is ignored. <Since version="1.4.0" /> Up to 1.3.0, epoch milliseconds were stored as UTC time and ISO values as their UTC instant, so these photos could land on the wrong day. <Since version="1.8.0" /> In 1.7.0 every completion that sent one of these dates answered `500`, because the parsed date could not be put in the task queue. The desktop app's backup always sends one, so it could not upload to a 1.7.0 server.

#### Headers:

- `Content-Type` - `multipart/form-data`
- `Authorization` - `Bearer <access token>` (or `Cookie` - `jwt=<access token>` as a fallback)

#### On completion:

On success the server:

- Writes the assembled file to `<upload root>/web/<sanitized filename>`. The upload root is the user's upload folder when an admin set one, otherwise `<scan_directory>/uploads` (`User.upload_root()`). The `web/` subfolder is created if missing; `web` is currently hardcoded as the origin device, so mobile backups land there too.
- <Since version="1.8.0" /> Copies the staged file to a hidden temporary file in that folder first (`.upload-*.part`, which no scan reads). The first statement of the transaction that follows takes the upload folder's lock (`api/photos/upload_copies.py` `hold_uploads`). On PostgreSQL that is `pg_advisory_xact_lock` keyed by the folder's real path, held until the commit or rollback, so the `existing_photo` check right after it reads a fresh snapshot. On SQLite it is the IMMEDIATE write lock the transaction already holds. Two completions into one folder therefore never decide on the same file at once, also when two accounts share an upload folder (the same scan directory and no upload folder of their own). Since the device is always `web`, the lock covers all of a user's uploads, so only several devices or users uploading at once ever wait on it. It is not a row lock, so it does not hold up anything else that writes rows of the user. Under the lock the copy is published with a hard link, which fails on a name that is taken instead of replacing the file there, so a file in the library is never overwritten or seen half written. A filesystem without hard links (CIFS, exFAT or FAT, some FUSE mounts such as rclone) gets the name reserved with an exclusive create (`open(path, "xb")`) and the temporary file renamed over that empty file (`os.replace`, in the same folder), so nothing is copied while the lock is held. A rename that fails (on Windows, when something holds the reserved name open) keeps its error. The reserved empty file is then removed when possible, and left only when that removal fails as well; the next completion passes such a file by, as it does after a kill between the two steps. Up to 1.7.0 two completions of the same bytes at once could make two photos, a failing one could delete the file the other had just imported, and an upload could overwrite the file of another photo with the same name.
- <Since version="1.8.0" /> An hourly sweep (`api/photos/upload_leftovers.py` `remove_upload_leftovers`, scheduled by `start_job_cleanup_service`) removes what a killed completion leaves in `<upload root>/web`: `.upload-*.part` copies, and empty files that no File row holds (a reserved name, only where there are no hard links). A file goes once its `st_mtime` and its `st_ctime` are both more than six hours old (`LEFTOVER_AGE_SECONDS`): the copy carries the modification time of the staged upload, so only `st_ctime` tells when the copy was made. The sweep leaves a folder alone while a user of that folder has an upload in COMPLETE, the state `claim_completion` commits before the completion writes anything to the folder and keeps until the completion is over; a killed completion keeps it until `delete_expired_uploads` removes the upload a day later. It lists the files before it asks, so a completion that starts in between is seen, and it looks at each file again right before it removes it, so a reserved name that a completion filled meanwhile stays. Other hidden files, symbolic links and folders are left alone. `verification/uploads/UploadLeftovers.tla` checks that the sweep never removes a file of a running completion, however long the computer slept, nor a file a File row holds, and that the leftovers of a killed completion go.
- Creates the photo (`create_new_image`) and queues one background task (`api.jobs.queue.enqueue_task`), `import_uploaded_photo` in `api/jobs/upload_import.py`, that processes it: thumbnails and metadata, then `add_photo_to_user_album` when `album_id` was sent (it checks again that the album is still yours and unlocked, and skips it otherwise), the device date fallback, tags, geolocation with the day album's place, and face extraction. A step that fails does not stop the others. Because of this, **clients do not need to call `/api/scanuploadedphotos/` afterwards**; the upload is already imported.
- <Since version="1.5.0" /> Counts the upload in your **Import Uploads** job (job type 20), opening one when you have none. You have at most one open import job: every upload adds one to its `progress_target`, and the task adds one to its `progress_current` once all its steps ran. The job finishes when it is sealed (see `POST /api/upload/seal/` below) and every counted upload was processed. A file that makes no photo (a sidecar, embedded media) is not counted, and neither is a duplicate. <Since version="1.8.0" /> The task records the upload as counted (`CountedJobItem`, keyed by its photo and the path it was published at) in the transaction that adds to `progress_current`, so a task the job queue hands out again after its worker was killed counts the upload once and only checks whether the job is done. A RAW or a Live Photo video uploaded next to its image joins the image's photo, but counts as an upload of its own. Up to 1.7.0 it counted the upload twice, and the job finished, with its follow-ups, before the other uploads were processed.
- When the import job finishes, requests your upload follow-ups (`api/jobs/upload_followups.py`). <Since version="1.9.0" /> They first join a Live Photo whose video came before its image (`repair_live_photos`), which removes the video's `Photo`, and then stack the bursts the new photos are in (`stack_new_bursts`). <Since version="1.5.0" /> They run the library-level steps a scan's follow-ups run: search embeddings for photos that have none (with tagging off the per-photo steps store none), a rebuild of the similarity index so new photos show up in semantic and similar-photo search, and encodings for faces that have none (faces read from XMP regions). Then `cluster_new_faces` queues **Find Similar Faces** (`cluster_all_faces`, which queues **Train Faces**) when the gates in `api/faces/clustering_gate.py` allow it: at least `MIN_NEW_FACES` (20) faces past the face watermark and `NEW_FACE_SHARE` (2 %) of the user's faces, the last clustering at least `CLUSTER_INTERVAL` (1 h) ago, the last uploaded file `UPLOAD_QUIET` (30 min) and the last face labelling `LABEL_QUIET` (15 min) ago, and no scan, face scan, clustering, training or upload import of the user's running. When there are enough faces but a gate holds it back, the run re-arms itself for the earliest allowed time. Every clustering records the highest face id it saw and when it ran (`UploadFollowupState.face_watermark`, `last_clustered_at`), and every face labelling, delete or restore stamps `last_face_label_at`. Requests are debounced per user: the run starts at most two minutes after the first request, so several import jobs in a row get one run, and a request during a run makes it go round once more. The run takes a per-user lease (`UploadFollowupState`), so two workers never run it at once. <Since version="1.7.0" /> A run that finds the lease held looks again when it expires, so the work of a worker that died mid-run is picked up instead of waiting for the next upload. Up to 1.4.0, uploaded photos stayed out of semantic search until the next scan or restart. <Since version="1.8.0" /> The request commits in the transaction that marks the job finished (in the task and in the sweeper below), so a worker killed between the two leaves both undone for the next delivery or sweep; up to 1.7.0 that kill lost the follow-ups. A run clears `photos_added` only once its pass is through, and only when no request came in during the pass (`photos_added_requests`), so a run killed mid-pass still rebuilds the similarity index when it runs again; up to 1.7.0 the flag was cleared before the steps and the new photos stayed out of the index. The similarity index rebuild renews the lease after every page it sends, also in the search embeddings job, so a rebuild longer than the 15-minute lease no longer lets a second run take the lease and do the steps at the same time. A step whose renewal finds the lease taken stops there, and the run ends; its Calculate Clip Embeddings or Generate Face Embeddings job ends as cancelled, not failed. When the embedding or the index step fails, `photos_added` stays set, so the next run rebuilds the index again.
- <Since version="1.7.0" /> Deletes the staged upload last. Any failure before that (a full disk while copying, a database error while making the photo or queuing its task) removes the copy (<Since version="1.8.0" /> only a file this completion put there and no photo holds), takes back the photo and the job count, and leaves the upload completable: retry `/api/upload/complete/` with the same `upload_id`. Up to 1.6.0 only some failures did, and the others left the upload id answering `400 "Upload has already been marked as complete"` or `404`. A second completion of the same upload while the first runs answers `400 "Upload has already been marked as complete"`.
- Deduplicates by hash: if a `Photo` with the same hash already exists, the file is not copied and no new import is performed (the endpoint still returns `200`); with `album_id`, the photo you already have is added to that album. <Since version="1.8.0" /> A same-named file in the upload folder with the same hash is imported where it is (a completion whose web process was killed after the copy leaves one); up to 1.7.0 it was answered as a duplicate and never imported. If a same-named file exists with a *different* hash, the image hash is appended to the basename (`<name>_<hash><ext>`). <Since version="1.8.0" /> When that name holds other bytes too, the upload goes to `<name>_<hash>_1<ext>`, `<name>_<hash>_2<ext>` and so on up to `_1000`, then one `<name>_<hash>_<random token><ext>`. A name whose file has another size than the upload is passed by without hashing it.

#### Response:

<Since version="1.5.0" /> `{"job_id": "<uuid>", "photo_id": "<uuid>"}`: the import job counting the upload and the photo it made, both `null` when the file made no photo. A duplicate answers `{"detail": "Photo duplicated. No new import performed.", "photo_id": "<uuid>"}`, with the photo you already have. <Since version="1.8.0" /> Up to 1.7.0 `photo_id` was `null` when the identical file was in the upload folder but not in your library. Up to 1.4.0, every completion answered `{}`.

The job is a normal job row (`GET /api/jobs/`), so a client can follow the processing:

- `progress_target`: the uploads counted so far, `progress_current`: those processed, done or failed. Show at most the target: a task that runs after the job was finished as lost can count past it.
- `result.stages`: per step (`media`, `album`, `date`, `tags`, `places`, `faces`), how many photos went through it without an error; a step with nothing to do counts as done.
- `result.failed_files`: the last 100 photos with an error, `{"photo_id", "file", "stage", "error"}`, where `stage` is the first step that failed and `photo_id` is what this endpoint answered.
- `result.error_count`, `result.errors`, `result.status`: as for every job.
- `result.lost`: uploads that were never processed, when the job was finished as lost (below).
- `result.followups_requested`: `true` once the job finished and requested the follow-ups.

The job counts every upload of the user, from the web app, the mobile app or another client, so a client shows it as "your uploads", not as its own files. It does not mark the job queue busy (`GET /api/rqavailable/` ignores it), and it cannot be cancelled or removed while it runs (`409`, code `upload_import_running`).

Error responses:

- `400` if the user has no configured scan directory, or the configured directory does not exist on disk.
- `400 "File type not allowed"` if the file fails the media-type check (`is_valid_media`); the chunked-upload record is deleted.
- <Since version="1.8.0" /> `409 "Every name for this upload holds another file"` when even the random name is taken, which in practice means never. The staged upload is deleted rather than kept for a retry, since a retry would find the same names taken.

:::note Authentication for the upload endpoints
Unlike the other endpoints, `/api/upload/` and `/api/upload/complete/` are plain Django views rather than DRF views, so DRF's authentication never runs. They call `JWTCookieAuthentication.authenticate_strict` themselves (`authenticate_upload_request`), which reads an `Authorization: Bearer <access token>` header first and falls back to the `jwt` cookie, whose value is the access token set on the response of `POST /api/auth/token/obtain/` and `POST /api/auth/token/refresh/`. Browser clients send the cookie automatically with `credentials: "include"`; other clients should send the header. A request without credentials returns `403 {"detail": "Authentication credentials were not provided"}`, and one with an expired or otherwise invalid token `403 {"detail": "Authentication credentials were invalid"}`. A malformed header, or a token for an account that is gone or deactivated, also answers `403 {"detail": "Authentication credentials were not provided"}`. Uploads must also be enabled: the endpoints check the `ALLOW_UPLOAD` site setting first and return `403 "Uploading is not allowed"` when it is off, so that 403 is not always an authentication problem.
:::

### `POST /api/upload/seal/`

<Since version="1.5.0" /> Tells the server an upload run is over: the import jobs it names take no more files, and finish once their uploads are processed. A file uploaded after that opens a new job.

#### Body (JSON):

- `job_ids` - The `job_id` values `POST /api/upload/complete/` answered during the run (at most 100).

Answers `{"sealed_job_ids": ["<uuid>"]}`, the jobs this call sealed. A job that was sealed already, has finished or is not yours is left out, not refused.

#### Headers:

- `Authorization` - `Bearer <access token>`

A client does not have to call it: a job that takes no file for 3 minutes is sealed by a sweeper that runs every minute, the path of the mobile app's backup, which uploads one file at a time with no end. The sweeper also finishes a sealed job whose uploads made no progress for 30 minutes while the job queue is empty (a worker stopped while it held them): the missing uploads count as failed (`result.lost`) and the follow-ups still run. <Since version="1.8.0" /> The sweeper also finishes a sealed job that counted all its uploads but whose last task died before it could finish the job; up to 1.7.0 such a job stayed "processing" forever. A lost job is finished, its missing uploads counted and its follow-ups requested in one transaction. A job whose finishing fails (the follow-up request raises) is left for the next sweep without holding up the other jobs. A lock conflict ("database is locked" on SQLite, a deadlock, lock or statement timeout on PostgreSQL) is only retried. Any other error is recorded (`result.finish_failures`, `result.finish_failing_since`), and a job that has failed to finish for 6 hours is finished with "The upload follow-ups could not be requested" in `result.errors` and status `partial_failure`; it then asks for the follow-ups once more, best effort.

The web app calls it when its upload queue drains.

### `GET /api/upload/status/`

<Since version="1.5.0" /> What your uploads are doing on the server, for the web app's upload card, the ring around the avatar and its **Importing your uploads** menu section (#2739). Everything in it is your own, staff included.

#### Query parameters (each repeatable, at most 100):

- `job_id` - Import jobs `POST /api/upload/complete/` answered. They are listed even once they finished, so a client sees them end.
- `photo_id` - Uploaded photos to check.

#### Response:

- `imports` - Your unfinished **Import Uploads** jobs (from any client, the mobile app's backup included, at most 20) and the named ones, newest first, as `GET /api/jobs/` lists them. Their `result` carries `failed_files` (`{"photo_id", "file", "stage", "error"}`, `stage` `media` meaning the file could not be read), `error_count`, `lost` and `followups_requested`.
- `ready_photo_ids` - The named photos that have their thumbnails, so they show in the timeline. The jobs are read before the photos: a photo whose job is listed as finished and that is not ready never will be.
- `followups` - `{"state", "next_run_at"}`: `running` while a follow-up run holds its lease, `pending` while one is scheduled within the next 3 minutes (a run waiting for a quiet period before face clustering is further out and counts as `idle`), else `idle`. `next_run_at` is the scheduled run, or `null`.

### `POST /api/scanuploadedphotos/`

Alias of `POST /api/fullscanphotos/` — both are handled by the same view (`FullScanPhotosView`). Despite the name it is **not** restricted to the upload folder: it queues a **full rescan of the user's entire scan directory**, reprocessing every file rather than only new or modified ones.

Returns `{"status": true, "job_id": "<uuid>", "job_ids": ["<uuid>"]}` on success; the job's row exists from that moment. Without a usable scan directory it answers 400, while a scan of the user is still queued or running 409 (code `job_already_running`, with that scan's `job_id` in the entry), and when the job cannot be queued 500 (code `job_start_failed`), all in the API's [error format](../../../user-guide/api-authentication.md#error-responses).

`GET` is still accepted but is marked deprecated in the OpenAPI schema (`deprecated=True`, "Use POST method instead"); new clients should use `POST`.

You normally do not need to call this after an upload — `POST /api/upload/complete/` already imports the file, including the caption, geolocation and face-extraction steps.
