# Coverage map: stateful code and its TLA+ verification

Status values: covered (models in verification/<area>/, results in expectations.json), planned (a later PR adds the models).
"Done" means a spec exists for the area, its findings are fixed or filed, and its expectations are recorded.

| Batch | Area(s) | Key paths | Status |
|---|---|---|---|
| W1 jobs | task-queue, clustering-gate, geocode throttle | api/jobs, models/{task_queue,long_running_job,counted_job_item}, faces/clustering_gate | covered |
| W1 uploads | uploads server | chunked_upload, views/upload.py, jobs/upload_* | covered |
| W1 scanning | scanning + watcher + sidecar lease | directory_watcher, photos/indexed_mtimes, models/sidecar_watch_lease | covered |
| W1 metadata | metadata edits/write-back, editor renditions, sync feed | metadata, editing, views/sync.py, sync_signals, models/{synced,deletion_log} | covered |
| W1 faces | faces/people, album members, duplicates, person shares | faces, albums/members, duplicates | covered |
| V1 trash | trash/deletion/retention, stacks | photos/{retention,file_cleanup,outside_library,files}, albums/auto_albums (delete missing), editing/cleanup, stacks | partly covered (RemoveGroups, TrashRetention, DeleteMissing; file_cleanup, outside_library and editing/cleanup not modelled yet) |
| V2 auth | auth/accounts/JWT/OIDC/user deletion (server) | accounts, views/{user,sso,password_reset} | covered: refresh tokens, the mobile password-change session hold, User row saves, SSO linking, library folder claims and scans after a library change (auth/); sign-up planned |
| V3 sharing | library shares + copies + copy budget, public links/expiry, library folders/exclusions, nextcloud | models/{library_share,copy_budget,file,photo_share,library_folder}, sharing, photos/{library_folders,excluded_folders}, accounts/directories, views/{library_shares,public_*}, nextcloud | partly covered (LibraryFolderOverlap, NextcloudChange, CopiesForget, CopyLock; public links planned) |
| V4 derived | thumbnails + HTTP cache, video transcode cache, similarity index, ML enrichment (caption/OCR/tags/embed vs user edits, model switch), zip downloads | thumbnails, serving/caching, video, search/{similarity,embedding_jobs}, classification, processing_jobs, photos/zip_downloads | planned |
| V5 organize | photo moves/renames, tags merge, bulk photo flags, auto albums/events, places, album CRUD/collections/comments/covers | photos/{moves,renames,files,media_files,library_files}, views/{photo_moves,photo_renames,tags,photos(bulk)}, albums/{auto_albums,user_albums,collections,comments,covers}, places | covered |
| V6 platform | runtime supervisor/sidecars/replicas/model downloads, db backup before migrate, upgrade tasks/release guard, self-updater, standalone lifecycle (instance lock, secret key), sqlite backend config, site/email settings, error reports, dataviz cache | runtime, updates, librephotos/*, jobs/{upgrade_tasks,release_guard}, error_reports, dataviz/stats | partly covered (BackupPrune, ErrorRepeat, InstanceLock, StageMarker, FolderSwap, SecretKey, UpgradeStart; sidecars, model downloads, release guard and site/email settings not modelled) |
| V7 web-core | web session/transport (+ api-client transport/jwt, shared with desktop/mobile), job following/polling, web upload queue (client), local storage migration, new-build reload | frontend api_client/{api,session,...}, packages/api-client/src/{transport,polling}, components/upload, api_client/jobs, util/storage, service/newBuildReload | covered (SessionRefresh, SessionPhase, UploadQueue, UploadQueueOwner, UploadProviderMount, FollowedJob, StorageMigration, NewBuildReload) |
| V8 web-ui-state | editor session/history/leave guard, drafts vs refetch, query cache optimistic updates/rollback/invalidation, selection + undo toasts, face dashboard selection, viewer timers | components/editor/{state,shell}, hooks/useServerDraft, lightbox, packages/api-client/src/hooks, photolist, facedashboard/hooks | planned |
| V9 mobile-sync | local-db core (migrate/reset/change hub), sync orchestrator + durable job queue, remote delta/seed/integrity, offline outbox replay | packages/local-db/src, mobile/src/{db,sync,mutations} | covered |
| V10 mobile-device | device media/hashing, backup upload worker, thumb cache, mobile session, online actions vs outbox, settings stores | mobile/src/sync/{device,upload,thumbs}, features/{backup,shareIntent,selection,albums,viewer,auth}, stores, lib | partly covered (MobileSession, MobileLogout, AuthFlip; the rest comes with B20) |
| V11 desktop-data | desktop local-db (Rust executor + change hub), library indexer vs fs watch, XMP write-back, server edit sync outbox | desktop/src/{db,library,edits}, src-tauri/src/{localdb,platform/watch.rs,listing.rs,xmp,commands.rs} | planned |
| V12 desktop-io | desktop backup upload, desktop session, file ops (trash/rotate/import/bookmarks), caches (disk LRU, tiles, image/info caches) | desktop/src/{server,lib,stage}, src-tauri/src/{server,ops,opened,folder_access,packaged/import.rs,diskcache,cache,pipeline,tiles} | partly covered (DesktopSession, SessionTransient) |

The goal is every row covered. The paths that count as stateful code, and so need a change under
`verification/` in the same PR, are the globs in `stateful-paths.json`.
