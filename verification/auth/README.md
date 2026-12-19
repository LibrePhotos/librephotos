# auth

TLA+ models of accounts and sign-in: refresh tokens against password changes and logout, the mobile app's
session hold during its own password change, writes of a loaded User row against a deletion, SSO linking and
provisioning by email, first-time setup and sign-ups, usernames that differ only in
case, and the folders a user's library claims.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code of the PR that added this folder (the fix of the findings below, on top of 002f132c5).

## TokenRevocation

Promise: once the owner changed the account's password, the other party never refreshes a session again: not
with a copy of the browser's refresh cookie, not with a token from a sign-in with the old password that was
still running, and not with a session it got by changing the password itself with an access token it held. The
browser that made the change stays signed in. The web keeps its refresh token in a script-readable cookie, so a
stolen token is usually a copy of exactly that cookie; ACCESS_TOKEN_LIFETIME is 5 minutes.

| Action | Backend |
|---|---|
| `LoginCheck` | `CustomTokenObtainPairView` -> `authenticate()`: reads the row and checks a password the other party knows (slow) |
| `LoginIssue` | `session_token_for` (`apps/backend/api/accounts/tokens.py`): `RefreshToken.for_user` INSERTs the OutstandingToken with no lock; the `password_fingerprint` claim is the hash the check read, and the access token copies it |
| `RefreshCheck(t)` | `CustomTokenRefreshView` -> `PasswordCheckedRefreshSerializer`: the claim must match the user's current `get_session_auth_hash()`, then simplejwt's checks; mints an access token with the same claim |
| `RefreshMint` | `str(refresh.access_token)` |
| `OwnerChange` | the owner's `PATCH /api/user/<id>/` with a new password, or a reset link: `save_user_fields` (`apps/backend/api/accounts/sessions.py`) commits the hash and `end_sessions` in one transaction |
| `TakeOverCheck` | the other party's `PATCH /api/user/<id>/` with an access token it holds, up to the write. `AccessCheck`: `PasswordCheckedJWTAuthentication` and `JWTCookieAuthentication` (`apps/backend/api/accounts/authentication.py`) refuse a token whose claim no longer matches. `CurrentPassword`: `require_current_password` (`apps/backend/api/serializers/user.py`) refuses the change without the account's current password, throttled like sign-in. Both read the row at the start of the request |
| `TakeOverWrite` | `save_user_fields`: with `CompareAndSet` it locks the row (`select_for_update` in `transaction.atomic()`) and answers 409 unless the stored hash is still the one the request was authenticated with; the new hash was computed before, outside the lock |
| `RotateOwner`, `RotateOther` | `RenewsOwnSessionMixin` -> `renew_session`, after the change committed: a new refresh token for whoever made the change, with the fingerprint of the hash that change wrote |
| `Logout` | `LogoutView` blacklists the browser's token |

Constants: `Revoke` (a change blacklists the tokens), `Fingerprint` (the refresh checks the claim), `AccessCheck`
(the authentication of every request checks it too), `CurrentPassword` (a change by a token holder needs the
current password), `CompareAndSet` (the write re-checks the stored hash under the row lock), `Cookie` (`"rotate"`: the changer's token is blacklisted with the others and replaced after
the commit; `"keep"`: it is left off the blacklist, the first version of this fix), `MaxTokens`, `MaxChanges`.

| Config | Revoke | Fingerprint | AccessCheck | CurrentPassword | CompareAndSet | Cookie | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| TokenRevocation | TRUE | TRUE | TRUE | TRUE | TRUE | rotate | current code | ok |
| TokenRevocationFixed | TRUE | TRUE | TRUE | TRUE | TRUE | rotate | current code, larger bounds | ok |
| TokenRevocationAccessCheckOnly | TRUE | TRUE | TRUE | FALSE | TRUE | rotate | one defence alone | ok |
| TokenRevocationCurrentPasswordOnly | TRUE | TRUE | FALSE | TRUE | TRUE | rotate | one defence alone | ok |
| TokenRevocationBrokenNoCompareAndSet | TRUE | TRUE | TRUE | TRUE | FALSE | rotate | mutation (the third version of this fix) | NoOldSessionAfterChange |
| TokenRevocationBrokenNoAccessCheck | TRUE | TRUE | FALSE | FALSE | FALSE | rotate | mutation (the second version) | NoOldSessionAfterChange |
| TokenRevocationBrokenKeepCookie | TRUE | FALSE | FALSE | FALSE | FALSE | keep | mutation (the first version) | NoOldSessionAfterChange |
| TokenRevocationBrokenNoFingerprint | TRUE | FALSE | FALSE | TRUE | FALSE | rotate | mutation (a sign-in racing the change) | NoOldSessionAfterChange |
| TokenRevocationBrokenNoRevoke | FALSE | FALSE | FALSE | FALSE | FALSE | keep | mutation (the code before any of this) | NoOldSessionAfterChange |
| TokenRevocationBrokenKeepWithFingerprint | TRUE | TRUE | TRUE | TRUE | TRUE | keep | mutation | ChangerStaysSignedIn |
| TokenRevocationLogoutRace | TRUE | TRUE | TRUE | TRUE | TRUE | rotate | current code, accepted | NoMintAfterLogout |

The logout race is accepted: a refresh that passed its checks just before the logout committed mints one more
access token, which expires within ACCESS_TOKEN_LIFETIME, as `LogoutView` says. The model leaves out a rehash of
the same password at sign-in (it changes the fingerprint and ends the other sessions once), setting the password
an account already has (`set_new_password` changes nothing then), the expiry a renewed session keeps, tokens
issued before the fingerprint claim existed, the throttle on wrong current passwords, and the recent-sign-in rule
for accounts without a password; the backend tests cover those.

## MobileSessionHold

Promise: while the mobile app changes its own password, no other request runs on the old session; a failing request
does not sign the app out while the change still runs, also after its hold timed out; once the new tokens are
stored, a request of the old session neither clears them nor overwrites the access token; and a logout during the
change wins: the tokens end up cleared and the change does not sign the app in again.

| Action | Mobile app |
|---|---|
| `ChangePatch` | `SettingsScreen.changePassword`: `holdSessionWhile` (`apps/mobile/src/lib/sessionGate.ts`) closes the gate, then the PATCH with `current_password` through the renewal client; the server blacklists the old refresh token |
| `ChangeSignIn` | the sign-in with the new password through the renewal client |
| `ChangeStore` | `onLoggedIn` -> `tokenStorage.setTokens` (`apps/mobile/src/lib/tokenStorage.ts`), a nested hold that starts a new session; skipped when a logout overtook the hold (`hold.abandoned`) |
| `ChangeTimeout` | the hold's `SESSION_HOLD_TIMEOUT_MS` (60 s) timer releases it while the PATCH or the sign-in still runs |
| `OtherStart`, `OtherEnd` | another hold that overlaps the change |
| `RefreshRead` | a request of the api client (`packages/api-client/src/transport/client.ts`) reads the session's refresh token through `sessionTokens.getRefreshToken` (`apps/mobile/src/lib/tokenStorage.ts`), which waits for the gate |
| `RefreshAnswer` | the server answers the refresh; the token is valid unless a change or a logout revoked it. |
| `RefreshApply` | the transport stores the new access token through `setAccessTokenFor(sent, access)` only while `sent` is still the stored refresh token (`storeIfCurrent`), and after a 401 clears only when the stored refresh token is still the request's (`ownedByAnotherSession`); `sessionTokens.clearTokens` then refuses while a password change runs (`isSessionRenewing`), and `onAuthError` signs out only after a clear |
| `Logout` | `endSession` (`apps/mobile/src/features/auth/session.ts`) -> `tokenStorage.logOutTokens`: every hold released (`abandonSessionHolds`), the tokens deleted. A session the server ended clears through `tokenStorage.clearTokens`, which releases no hold |

Constants: `Nesting` (`"count"`: holds are counted, the code; `"overwrite"`: one pending flag that the first hold
to end clears, the fourth version of this fix), `Compare` (a refresh answer counts only for the refresh token still
stored), `RenewGuard` (a 401 does not clear while a password change runs; `FALSE`: only while the gate is closed, the
fifth version),
`Abandon` (a logout releases the holds and clears for real; `FALSE`: clearing is a no-op during a hold),
`AbandonCheck` (the change does not store its sign-in after a logout), `MaxRefreshes`.

| Config | Nesting | Compare | RenewGuard | Abandon | AbandonCheck | Kind | Expected |
|---|---|---|---|---|---|---|---|
| MobileSessionHold | count | TRUE | TRUE | TRUE | TRUE | current code | ok |
| MobileSessionHoldFixed | count | TRUE | TRUE | TRUE | TRUE | current code, larger bounds | ok |
| MobileSessionHoldBrokenOverwrite | overwrite | TRUE | TRUE | TRUE | TRUE | mutation (checks `GateHeldDuringChange`) | GateHeldDuringChange |
| MobileSessionHoldBrokenNoCompare | count | FALSE | TRUE | TRUE | TRUE | mutation (checks `NewSessionKept`) | NewSessionKept |
| MobileSessionHoldBrokenHeldOnly | count | TRUE | FALSE | TRUE | TRUE | mutation, the fifth version (checks `ChangeNotUndone`) | ChangeNotUndone |
| MobileSessionHoldBrokenNoAbandon | count | TRUE | TRUE | FALSE | TRUE | mutation (checks `LogoutWins`) | LogoutWins |
| MobileSessionHoldBrokenNoAbandonCheck | count | TRUE | TRUE | TRUE | FALSE | mutation (checks `LogoutWins`) | LogoutWins |
| MobileSessionHoldRound4 | overwrite | FALSE | FALSE | FALSE | FALSE | mutation (the fourth version of this fix) | LogoutWins |

`ChangeStore` is one step in the model. In the code, the change checks `hold.abandoned`, then `onLoggedIn` awaits `localDb()` before `enterAccount` captures #3177's `leaves` counter, so a logout that lands in that microtask gap is caught by neither check. A tap cannot land there, since nothing renders in between, and the model does not split the step.

The model treats storing the two tokens as one step and leaves out the auth store's status flag: a logout that
lands between the two keychain writes is covered by `setTokens` forgetting the tokens of an abandoned hold, and a
logout during `onLoggedIn` by the mobile tests (`sessionGate.test.ts`, `SettingsScreen.test.tsx`).

## UserRowSave

Promise: a deleted account stays deleted, and the stored password is the last one a user or a reset link set.

| Action | Backend |
|---|---|
| `Load(reset)` | `PasswordResetConfirmView._user_from_uid` |
| `Load(edit)` | `ManageUserViewSet.get_object()`, or the Django admin's change form (`UserAdmin.save_model` in `apps/backend/api/admin.py` saves `form.changed_data` through `save_user_fields`); also `SSOSocialAccountAdapter._connect` loading the matched account with `only("pk", "last_modified")` |
| `Save(p)` | `save_user_fields(user, <changed columns>)`: `save(update_fields=[..., "last_modified"])`, which raises `Model.NotUpdated` (a 404) when the row is gone. allauth's `SocialLogin.connect` saves the deferred row as `update_fields=["last_modified"]` |
| `SelfChange` | `UserSerializer.update` through `save_user_fields` |
| `Delete` | `DeleteUserViewSet.destroy` |
| `Crash`, `Retry` | a kill or a lost answer between load and save, and the client's retry |

Constant `Mode`: `"full"` is a `save()` without `update_fields` (UPDATE, then INSERT with every loaded column
when it matched no row), `"fields"` the code, `"fields_insert"` a mutation.

| Config | Mode | Kind | Expected |
|---|---|---|---|
| UserRowSaveResurrect | fields | current code | ok (NoResurrection) |
| UserRowSaveRevert | fields | current code | ok (NoPasswordRevert) |
| UserRowSaveFixed | fields | fixed model, both properties | ok |
| UserRowSaveBrokenFullSave | full | mutation (the code before this fix) | NoResurrection |
| UserRowSaveFixedBroken | fields_insert | mutation | NoResurrection |

## SignUp

Promise (`apps/backend/api/serializers/user.py` `SignupUserSerializer`): of any number of sign-ups at once, at most one becomes the admin (`OneAdminBySignUp`); nobody gets an account who may not have one when it is decided, so not after another finished the first-time setup and not after registration was turned off (`OnlyWhileAllowed`); a name taken meanwhile is told, not a 500 (`NameClashIsToldSo`); the setup ends with an admin (`SetupEnds`).

| Action | Backend |
|---|---|
| `Permit` | `IsAdminOrFirstTimeSetupOrRegistrationAllowed` (`may_create_account`) and `validate_username`, before the lock |
| `Hold` | `hold_signups` (`apps/backend/api/accounts/signup_lock.py`): a PostgreSQL advisory lock until the commit, SQLite's `BEGIN IMMEDIATE` |
| `Decide` | `_account_to_write` asks both again (`Recheck`), then whether there is a superuser |
| `Insert` | one `INSERT` with the hashed password, and the commit |
| `CreateAdmin` | `manage.py createadmin`, which makes an admin of its own under the same lock |
| `SsoCreate` | `SSOSocialAccountAdapter.save_user`, under the same lock, never a superuser |
| `Close` | an admin turns `ALLOW_REGISTRATION` off; it is read from the database on every use |
| `Kill` | the worker process dies before the commit; the person tries again |

Constants: `Signups`, `Names` (they may want the same one), `Open` (registration is open at the start), `Operator`, `Sso`, `MaxKills`; switches `Locked`, `Recheck`, `TwoStep` (the row first, the password hash and the admin flag in a second write).

| Config | Kind | Expected |
|---|---|---|
| SignUp | current code, registration closed | ok |
| SignUpOpen | current code, registration open | ok |
| SignUpBrokenUnlocked | mutation (the code before #2977) | OneAdminBySignUp |
| SignUpBrokenNoRecheck | mutation | OnlyWhileAllowed |
| SignUpBrokenNoRecheckName | mutation | NameClashIsToldSo |
| SignUpBrokenTwoStep | mutation (the code before #2059) | liveness SetupEnds |

A sign-up's email is trusted only for the first admin (`email_trusted`), and an address is not unique: two accounts may have the same one, and then neither is linked by single sign-on (SsoLink). Last confirmed against 2b0bc57f1.

## SsoLink

Promise: a victim's IdP identity only ever opens the victim's own account, a first SSO login never makes a
second account for an email that has one, and no identity is linked to an account deactivated before the link. A local user (the squatter) can type any email into their profile.

| Action | Backend |
|---|---|
| `SetEmail` | `UserSerializer.update` -> `assign_email`: a self-edit by a user who is not staff leaves `email_trusted` FALSE |
| `Lookup(f)` | `SSOSocialAccountAdapter.pre_social_login` -> `_account_with_email`: refused when 2+ accounts have the email, refused (`email_not_trusted`) when the one match is not trusted, linked otherwise; no match goes to provisioning |
| `Finish(f)` | link: `_connect`, which locks the row (`select_for_update` in `transaction.atomic()`) and links only an account that is still active, trusted and has the address; provision: `SSOSocialAccountAdapter.save_user` under `hold_signups()` in `transaction.atomic()`, looking the email up again first |
| `Deactivate(a)` | an admin turns the account off |
| `Crash(f)` | the login dies before it finishes |

Constants: `Trusted` (only a trusted email links), `Lock` (provisioning re-looks-up under the sign-up lock),
`SameUsername` (the two logins would insert the same username, which the unique index refuses), `Provisioning`
(`OIDC_ALLOW_SIGNUP` with email configured), `Recheck` (the link re-checks the account under its row lock).

| Config | Trusted | Lock | SameUsername | Kind | Expected |
|---|---|---|---|---|---|
| SsoLinkCapture | TRUE | TRUE | TRUE | current code | ok (NoCapture) |
| SsoLinkDuplicate | TRUE | TRUE | FALSE | current code | ok (NoDuplicate) |
| SsoLinkDuplicateSameName | TRUE | TRUE | TRUE | current code | ok (NoDuplicate) |
| SsoLinkDeactivate | TRUE | TRUE | FALSE | current code | ok (NoLinkToInactive) |
| SsoLinkFixed | TRUE | TRUE | FALSE | fixed model, all three properties | ok |
| SsoLinkFixedBrokenNoLock | TRUE | FALSE | FALSE | mutation | NoDuplicate |
| SsoLinkFixedBrokenUntrusted | FALSE | TRUE | FALSE | mutation | NoCapture |
| SsoLinkFixedBrokenNoRecheck | TRUE | TRUE | FALSE | mutation (`Recheck = FALSE`, the first version of this fix) | NoLinkToInactive |

`Recheck` is TRUE in every configuration but `SsoLinkFixedBrokenNoRecheck`.

The models leave out the admin's side of trust (an admin setting an email trusts it) and the migration that
decides the trust of emails that existed before it, and how addresses are compared (equal apart from the case of
A to Z, in Python, not with the database's `iexact`); the backend tests cover those.

## MobileSsoHandoff

Promise: a single sign-on of the mobile app gives a session only to the app that started it, and each one-time code
gives at most one session. The attacker has its own `code_verifier`, can make the victim's browser start a sign-in it
chose (the victim's identity provider session completes it), and, with `Intercept`, has a malicious app on the
victim's phone that may receive redirects to the app scheme in place of LibrePhotos.

| Action | Backend |
|---|---|
| `AppStart` | `MobileSSOStartView` (`apps/backend/api/views/sso.py`) with the app's own `code_challenge` and `redirect_uri` |
| `Phish(t)` | the attacker's link to the same view with its own challenge and target `t`; `allowed_redirect` (`apps/backend/api/accounts/mobile_sso.py`) refuses every target not on `MOBILE_SSO_REDIRECTS` and every web address |
| `Finish(f)` | `sso_finish` -> `pending_flow`, `issue_code` (a `HandoffCode` bound to the user and the challenge), `app_redirect` |
| `Deliver(n, p)` | the phone hands the redirect to LibrePhotos or, with `Intercept`, to the malicious app |
| `Exchange(p, n)` | `MobileSSOTokenView` -> `redeem_code`: burns the code (`BlacklistedToken` `get_or_create`, one winner), then compares the SHA-256 of the verifier with the challenge |

Constants: `AllowList` (the start refuses targets not on the list), `Pkce` (the exchange checks the verifier),
`SingleUse` (a code is burnt by its first exchange), `Intercept`, `PhishApp` (the attacker's sign-in may target the
app scheme). Bounds: three codes, each sent at most twice.

| Config | AllowList | Pkce | SingleUse | Intercept | PhishApp | Kind | Expected |
|---|---|---|---|---|---|---|---|
| MobileSsoHandoff | TRUE | TRUE | TRUE | TRUE | FALSE | current code | ok |
| MobileSsoHandoffBrokenOpenRedirect | FALSE | TRUE | TRUE | TRUE | FALSE | mutation (any redirect_uri) | AttackerHasNoSession |
| MobileSsoHandoffBrokenNoPkce | TRUE | FALSE | TRUE | TRUE | FALSE | mutation (no verifier check) | AttackerHasNoSession |
| MobileSsoHandoffBrokenReplay | TRUE | TRUE | FALSE | TRUE | FALSE | mutation (a code works twice) | OneSessionPerCode |
| MobileSsoHandoffMaliciousApp | TRUE | TRUE | TRUE | TRUE | TRUE | current code, accepted | AttackerHasNoSession |

The malicious-app case is accepted: a custom URL scheme cannot be claimed (RFC 8252, 8.6), so an app on the victim's
own phone that registers `librephotos://` and opens the attacker's sign-in there receives the code for its own
verifier. Without such an app (`MobileSsoHandoff`) the attacker gets nothing. The model leaves out the two-minute
code expiry, the ten-minute age of a started sign-in and the password fingerprint in the code; the backend tests
(`apps/backend/api/tests/users_and_auth/test_mobile_sso.py`) cover those.

## DirOverlap

Promise: no two users' libraries overlap (#2034), also when two admins change them at once or a request saves a
row it loaded before another changed the library.

| Action | Backend |
|---|---|
| `Load(r)` | `ManageUserViewSet.get_object()` |
| `Check(r)` | `normalize_scan_directory` answers early; with `Lock`, `claim_directories` (`apps/backend/api/accounts/directories.py`) takes the library folders lock (`hold_library_folders` in `api/accounts/library_lock.py`: `pg_advisory_xact_lock` on PostgreSQL, the IMMEDIATE transaction on SQLite) and runs the overlap check again in the transaction that saves, on the paths the request resolved before the lock (`ResolvedPaths`) |
| `Save(r)` | `save_user_fields(instance, changed)` with `FieldSave`, a full `save()` without |
| `Crash(r)` | the request dies before it saves |

Constants: `Lock`, `FieldSave`, `WithStale` (a third request edits only A's name), `InitA`, `R1Target`.

| Config | Lock | FieldSave | Kind | Expected |
|---|---|---|---|---|
| DirOverlapConcurrent | TRUE | TRUE | current code | ok |
| DirOverlapStale | TRUE | TRUE | current code | ok |
| DirOverlapBrokenNoLock | FALSE | TRUE | mutation (the code before this fix) | NoOverlap |
| DirOverlapBrokenFullSave | TRUE | FALSE | mutation | NoOverlap |

The model's folders are resolved paths: the code resolves every path it compares (`realpath`, which folds a symlink or
junction onto its target) before the lock and compares those spellings under it, so an alias of another user's folder
is the same folder here. The same lock and check guard a scan directory given on user creation and the folder
`auto_create_user_directory` assigns; `sharing/LibraryFolderOverlap.tla` models library folder adds against scan directory changes.

## MainFolderRemoved

Promise: an admin can take the photo folder out of a library (`RemovedWhenToldSo`), is refused only while the library
has further folders (`RefusedOnlyForAFolder`), and no further folder is left in a library without a photo folder, which
no scan would read (`NoFolderWithoutMain`).

| Action | Backend |
|---|---|
| `Load(r)` | `ManageUserViewSet.get_object()`; `ManageLibraryFoldersView` and the checks before the lock |
| `Lock(r)` | `hold_library_folders` (`apps/backend/api/accounts/library_lock.py`); with `ReadAgain`, `add_library_folder` reads the photo folder again (`apps/backend/api/photos/library_folders.py`) |
| `Remove` | `ManageUserSerializer.update` with an empty `scan_directory`: `claim_directories` -> `refuse_to_leave_folders` (`apps/backend/api/accounts/directories.py`), then `save_user_fields` |
| `Add` | `reject_library_folder_claim` -> `_require_room`, then `LibraryFolder.objects.create` |
| `Kill(r)` | the request dies; its transaction and lock go with it |

| Config | CheckFolders | ReadAgain | Kind | Expected |
|---|---|---|---|---|
| MainFolderRemoved | TRUE | TRUE | current code | ok |
| MainFolderRemovedBrokenNoCheck | FALSE | TRUE | mutation | NoFolderWithoutMain |
| MainFolderRemovedBrokenStaleAdd | TRUE | FALSE | mutation | NoFolderWithoutMain |

A scan that runs while the folder is removed imports nothing more from it: that is `ScanDirChange`, whose `Move` is any
change of the library, an emptied one included.

`GET /api/user-setting-defaults/` needs no model: it reads no row and writes none, it answers with the field defaults
of a new `User`.

## ScanDirChange

Promise: a scan imports a file into a user's library only while the file lies in it: not after the library moved,
nor after the folder was removed from it or left out (`NoImportOutsideLibrary`); and a group whose library never moved
is imported (`ImportsWhileUnmoved`).

| Action | Backend |
|---|---|
| `Walk` | `scan_photos` reads the library once (`library_of(user, folders).version()`), walks it and queues `handle_file_group(..., library=<version>)` per file group (`apps/backend/api/directory_watcher/scan_jobs.py`) |
| `Import(g)` | `_handle_media_group` -> `group_files_into_photo` -> `_photo_for_group`: with `Recheck = "locked"`, `_require_library` takes the lock shared (`share_library_folders`) in the transaction that inserts the Photo, reads the library again, and goes on only when its version is the walk's or every path is still in it (`api/directory_watcher/file_handlers.py`) |
| `ImportChecked(g)`, `Crash(g)` | the insert after an unlocked check, and a worker killed between the two |
| `Move` | any change of the library under the lock: the scan directory or upload folder (`ManageUserSerializer.update`), a library folder added or removed (`add_library_folder`, `remove_library_folder`), folders left out (`set_excluded_folders`) |
| `Give`, `ScanC` | the old folder given to user C, and C's scan |

| Config | Recheck | Kind | Expected |
|---|---|---|---|
| ScanDirChange | locked | current code | ok |
| ScanDirChangeBrokenNoRecheck | none | mutation (the code before this fix) | NoImportOutsideLibrary |
| ScanDirChangeBrokenUnlocked | unlocked | mutation (the early check in `_handle_media_group` alone) | NoImportOutsideLibrary |
| ScanDirChangeBrokenOverSkip | lockedSkip | mutation (a check that never imports) | ImportsWhileUnmoved |

The model leaves out the files a refused group reads before the insert (its File rows stay without a photo; the
next owner's scan of that folder takes them, as for a path another user scanned first), the count of skipped files
in the job's result and a folder the library gains during the walk, whose files are imported when every
path of their group is in the current library.

## UsernameCase

Promise: with their username in any case and their password, people get into their own account, whoever else signs
up (`OwnerCanSignIn`), and the exact name always finds its own account (`ExactNameFindsItsAccount`); nobody gets a
name that differs only in case from another account's (`NoNewPair`), is told so instead of a 500
(`NameClashIsToldSo`), is not refused their own name in another case (`OwnNameInAnotherCase`), `createuser --update` sets the password of the account whose name was typed when there is one (`UpdateKeepsTheTypedAccount`), and `createadmin --update` sets the password of the superuser whose name was typed when there is one (`AdminUpdateKeepsTheTypedAccount`).

| Action | Backend |
|---|---|
| `Hold` | `hold_signups` (`apps/backend/api/accounts/signup_lock.py`) in the transaction that writes the name |
| `Check` | `is_taken` (`apps/backend/api/accounts/usernames.py`): an account whose `folded` name (NFKC, lower case) is the same, besides the renamed one |
| `Write` of a creator | `SignupUserSerializer` (open sign-up, first-time setup), `UserSerializer.create` (an admin adds a user), `createadmin`, `createuser`, and `NoLocalSignupAccountAdapter.populate_username` in `SSOSocialAccountAdapter.save_user`, which takes another name instead of being refused |
| `Write` of a renamer | `ManageUserSerializer.update` and `UserForm` in `apps/backend/api/admin.py` (the Django admin) |
| `Update` | `createuser --update`: the first of `accounts_named(typed name)`, the exact name first |
| `AdminUpdate` | `createadmin --update`: the first superuser of `accounts_named(typed name)`, or the first account when none of them is a superuser |
| `SignIn` | `AUTHENTICATION_BACKENDS`: `ModelBackend` for the exact name, then `AnyCaseUsernameBackend` (`apps/backend/api/accounts/sign_in_backend.py`), which tries the password on every account of that name, the lower-case one first, then the oldest. The token endpoint, Basic auth and the Django admin's login all go through it |

Constants: `Pair` (the server already has accounts whose names differ only in case), `Fold` (names are compared
whatever their case and stored in lower case), `ExceptSelf` (a rename leaves out its own account), `Locked`,
`TryAll` (`FALSE` is allauth's backend, which signs nobody in when two accounts match), `ExactFirst` (`createuser --update` looks up the name as typed; `FALSE` is the folded name), `AdminExact` (`createadmin --update` looks up the name as typed; `FALSE` is the folded name).

| Config | Pair | Fold | ExceptSelf | Locked | TryAll | Kind | Expected |
|---|---|---|---|---|---|---|---|
| UsernameCase | FALSE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| UsernameCasePair | TRUE | TRUE | TRUE | TRUE | TRUE | current code, accounts like these from before | ok |
| UsernameCaseBroken | FALSE | FALSE | TRUE | TRUE | FALSE | mutation (the code before this fix) | OwnerCanSignIn |
| UsernameCaseBrokenExactCheck | FALSE | FALSE | TRUE | TRUE | TRUE | mutation | NoNewPair |
| UsernameCaseBrokenOneMatch | TRUE | TRUE | TRUE | TRUE | FALSE | mutation (new names checked, sign-in as before) | OwnerCanSignIn |
| UsernameCaseBrokenUnlocked | FALSE | TRUE | TRUE | FALSE | TRUE | mutation | NameClashIsToldSo |
| UsernameCaseBrokenOwnName | FALSE | TRUE | FALSE | TRUE | TRUE | mutation | OwnNameInAnotherCase |
| UsernameCaseBrokenUpdateLookup | TRUE | TRUE | TRUE | TRUE | TRUE | mutation (`ExactFirst = FALSE`, `createuser --update` before this fix) | UpdateKeepsTheTypedAccount |
| UsernameCaseBrokenAdminLookup | TRUE | TRUE | TRUE | TRUE | TRUE | mutation (`AdminExact = FALSE`, `createadmin --update` before this fix) | AdminUpdateKeepsTheTypedAccount |

Two accounts of one name that also have the same password are told apart by the exact name only. The model leaves
out letters outside ASCII (`folded` compares them in Python, the same on PostgreSQL and SQLite) and Django's
own `createsuperuser`, which compares the exact name; an account it makes locks nobody out, because sign-in
tries every account of the name.
