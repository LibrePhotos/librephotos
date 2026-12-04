---
title: "Writes of shares"
description: "How album settings, album members, library shares, the recipients of a person and the links of a deleted account are written when two requests meet"
sidebar_position: 18
---

<Since version="1.8.0" />

## Album settings

Every request that changes a user album saves it through `save_album` (`apps/backend/api/albums/members.py`): the columns the request changed and `created_on`, which the sidebar sorts by. A row that is gone is a 404. Up to 1.7.0 the requests saved the whole row as they had loaded it. A "select all" adds its photos between the two, so the save wrote back a title, a lock or a **What members see** switch changed meanwhile, and inserted an album deleted meanwhile again.

Photos added, an album shared, or photos taken out while the album is deleted are a 404 too (`while_the_album_stays`), a 500 before. A foreign key is only checked at the commit, so the helper wraps the transaction. When the album is still there, something else the request names went meanwhile (the account, a photo), and the answer is a 409. After the save the album is read again, so the answer has the switches as they are, not as the request loaded them.

## Album members

`set_member_role` locks the membership row. Without one there is nothing to lock, so two requests sharing the same album with the same person both insert it. The second waits for the first on the unique constraint, and starts over with the row the first committed (`_joined`); it was an `IntegrityError` before. Unsharing someone who has no membership does nothing. Before, it still wrote the tombstone that takes the album off their phone, also when a share of the album with them was committed at the same time.

The album row is not locked: `add_photos` holds the membership row when it bumps the album, so the other order could deadlock.

## Library shares

`LibraryShareViewSet` (`apps/backend/api/views/library_shares.py`) writes a share in one transaction with the bump of the photos it redacts (`_library_share_saved` in `api/sync_signals.py`). Django sends `post_save` after the save has committed, so a process killed in between left the phone of the recipient with the places and names the switch had taken away. Ending a share needs no such transaction: `post_delete` runs inside the delete's own. A second share of the same pair that passes the first check is refused by the unique constraint, as the same `library_already_shared`; a change of a share that ended meanwhile is a 404.

## The recipients of a person

`set_recipients` (`apps/backend/api/faces/person_shares.py`) takes the row lock of the owner's account first, so two lists are saved one after the other and the second sees the rows of the first. With it go the accounts of the people on the old and the new list (see below). Not the person's row: deleting and labelling faces lock the photo before the person, and the approvals written here take a key lock on the photo.

## The order of account locks

A transaction that needs the row of an account and other rows locks the accounts first, all it needs in one query in the order of their ids: `lock_users` in `apps/backend/api/accounts/user_locks.py`. After them come the library share, the person, the photo and the rest, in the [order of their own](./derived-data.md#row-lock-order). The advisory locks of sign-up and of the library folders (`hold_signups`, `hold_library_folders`) come before the accounts.

| Transaction | Accounts it locks first |
|---|---|
| Deleting accounts (`_lock_accounts` in `accounts/deletion.py`) | every account deleted together, `deleted`, and the owners of the libraries shared with them |
| Changing or ending a library share | the owner |
| Starting a library share | the owner and the recipient |
| `set_recipients` | the owner, the people on the list before and on the new one |
| A report of removed files (`ScanFilesView`) | the account whose files they are |
| A place (`places/membership.py`) | the owner |
| A job for everyone (`lock_all_starts`) | every account |

`lock_users` takes `FOR NO KEY UPDATE`, so other requests can still write rows that point at the account, whose foreign key takes a key lock, while a large deletion runs. A job start waits for it. Without this order PostgreSQL ended one of the two with a deadlock: a deletion met a switch of a library share, a report of removed files met a change of a library share, or a person shared with an account of a lower id met the start of a job for everyone.

What a delete removes is read before its transaction begins. A library share or a job that another request commits in between points at the account, and the delete fails on the foreign key with everything as it was. `DeleteUserViewSet` then runs it once more, with the new row.

## The links of a deleted account

`turn_off_public_links` (`apps/backend/api/accounts/deletion.py`) is a `post_delete` receiver of the account. By then the photos and albums belong to `deleted`, in the same transaction, and their rows are locked: a link the owner turned on since the deletion began is seen and turned off, and a later one waits for the commit and is refused, because the link endpoints look for the owner again under the row lock. Up to 1.7.0 it ran before the photos changed hands, and a link turned on in between stayed on for good, as nobody can sign in as `deleted`.

## Tests and models

- `apps/backend/api/tests/sharing_and_public/test_share_write_races.py` and `test_share_write_races_postgres.py` (two connections).
- `verification/sharing/AlbumSave.tla`, `AlbumMember.tla`, `LibraryShareSend.tla`, `PersonRecipients.tla`, `DeletedOwnerLinks.tla` and `AccountLocks.tla`.
