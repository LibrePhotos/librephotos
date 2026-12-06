---- MODULE UserRowSave ----
\* One api.User row and the requests that write it.
\*   reset  : PasswordResetConfirmView.post (apps/backend/api/views/password_reset.py):
\*            _user_from_uid loads the row, check_token, validate_password,
\*            set_password (PBKDF2, ~0.5 s), then save_user_fields(user, ["password"])
\*            (apps/backend/api/accounts/sessions.py).
\*   edit   : ManageUserViewSet partial_update -> ManageUserSerializer.update
\*            (apps/backend/api/serializers/user.py): get_object() loads the row,
\*            the fields are applied, save_user_fields with the columns that
\*            changed. The Django admin (UserAdmin.save_model) does the same
\*            with form.changed_data. The same shape: SSOSocialAccountAdapter._connect ->
\*            allauth SocialLogin.connect -> user.save() on a row loaded with
\*            only("pk", "last_modified"), which Django saves as
\*            update_fields=["last_modified"].
\*   self   : UserSerializer.update: save_user_fields with the columns sent.
\*   delete : DeleteUserViewSet.destroy -> user.delete() in one transaction
\*            (pre_delete hand-over, then the DELETE, then COMMIT).
\* Django's Model.save() without update_fields on a loaded instance runs
\* UPDATE ... WHERE id=pk and, when that touches 0 rows, INSERT with the same
\* pk and every loaded column (Model._save_table). Mode = "full" is that.
\* Mode = "fields" is the code: save(update_fields=<changed columns>), which
\* raises Model.NotUpdated when 0 rows match (a 404 from save_user_fields).
\* Mode = "fields_insert" is a mutation: the changed columns only, but still
\* INSERT when the row is gone.
\* The reset token is default_token_generator's: valid only while the stored
\* password hash is the one it was made from (tokenPw).
\* Both PostgreSQL (READ COMMITTED; an UPDATE blocked on the deleting
\* transaction re-reads the row, sees it gone, 0 rows) and SQLite (separate
\* autocommit statements; the delete holds the write lock until COMMIT)
\* give the same two orders here, so there is no DB constant.
EXTENDS Naturals

CONSTANTS Mode, Retries, MaxPw

Procs == {"reset", "edit"}

VARIABLES exists, pw, latestPw, deletedOnce, tokenPw, nextPw,
          pc, snap, tries, selfDone
vars == <<exists, pw, latestPw, deletedOnce, tokenPw, nextPw, pc, snap, tries, selfDone>>

Init ==
  /\ exists = TRUE
  /\ pw = 0
  /\ latestPw = 0
  /\ deletedOnce = FALSE
  /\ tokenPw = 0
  /\ nextPw = 1
  /\ pc = [p \in Procs |-> "idle"]
  /\ snap = [p \in Procs |-> 0]
  /\ tries = [p \in Procs |-> 0]
  /\ selfDone = FALSE

\* _user_from_uid / get_object(): read the committed row.
Load(p) ==
  /\ pc[p] = "idle"
  /\ tries[p] < Retries
  /\ exists
  /\ (p = "reset" => pw = tokenPw)
  /\ pc' = [pc EXCEPT ![p] = "loaded"]
  /\ snap' = [snap EXCEPT ![p] = pw]
  /\ tries' = [tries EXCEPT ![p] = @ + 1]
  /\ UNCHANGED <<exists, pw, latestPw, deletedOnce, tokenPw, nextPw, selfDone>>

\* user.save() / instance.save()
Save(p) ==
  /\ pc[p] = "loaded"
  /\ nextPw <= MaxPw
  /\ LET newPw == IF p = "reset" THEN nextPw ELSE snap[p]
         writesPw == p = "reset" \/ Mode = "full"
     IN
       IF exists THEN
         /\ pw' = IF writesPw THEN newPw ELSE pw
         /\ latestPw' = IF p = "reset" THEN nextPw ELSE latestPw
         /\ exists' = TRUE
         /\ pc' = [pc EXCEPT ![p] = "done"]
       ELSE IF Mode \in {"full", "fields_insert"} THEN
         /\ exists' = TRUE
         /\ pw' = newPw
         /\ latestPw' = IF p = "reset" THEN nextPw ELSE latestPw
         /\ pc' = [pc EXCEPT ![p] = "done"]
       ELSE
         /\ pc' = [pc EXCEPT ![p] = "failed"]
         /\ UNCHANGED <<exists, pw, latestPw>>
  /\ nextPw' = IF p = "reset" THEN nextPw + 1 ELSE nextPw
  /\ UNCHANGED <<deletedOnce, tokenPw, snap, tries, selfDone>>

\* Hard kill or client timeout between load and save; the client may retry.
Crash(p) ==
  /\ pc[p] = "loaded"
  /\ pc' = [pc EXCEPT ![p] = "idle"]
  /\ UNCHANGED <<exists, pw, latestPw, deletedOnce, tokenPw, nextPw, snap, tries, selfDone>>

\* A retry after an answer that never arrived.
Retry(p) ==
  /\ pc[p] \in {"done", "failed"}
  /\ pc' = [pc EXCEPT ![p] = "idle"]
  /\ UNCHANGED <<exists, pw, latestPw, deletedOnce, tokenPw, nextPw, snap, tries, selfDone>>

\* PATCH /api/user/<id>/ {password, ...}: save(update_fields=[field, "password"]).
SelfChange ==
  /\ ~selfDone
  /\ exists
  /\ nextPw <= MaxPw
  /\ pw' = nextPw
  /\ latestPw' = nextPw
  /\ nextPw' = nextPw + 1
  /\ selfDone' = TRUE
  /\ UNCHANGED <<exists, deletedOnce, tokenPw, pc, snap, tries>>

\* DELETE /api/delete/user/<id>/: the transaction commits.
Delete ==
  /\ exists
  /\ ~deletedOnce
  /\ exists' = FALSE
  /\ deletedOnce' = TRUE
  /\ UNCHANGED <<pw, latestPw, tokenPw, nextPw, pc, snap, tries, selfDone>>

Next ==
  \/ \E p \in Procs : Load(p) \/ Save(p) \/ Crash(p) \/ Retry(p)
  \/ SelfChange
  \/ Delete

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ exists \in BOOLEAN /\ deletedOnce \in BOOLEAN /\ selfDone \in BOOLEAN
  /\ pw \in 0..MaxPw /\ latestPw \in 0..MaxPw /\ nextPw \in 1..(MaxPw + 1)
  /\ pc \in [Procs -> {"idle", "loaded", "done", "failed"}]

\* A deleted account stays deleted (DeleteUserViewSet; api/accounts/deletion.py).
NoResurrection == deletedOnce => ~exists

\* The stored password is the last one a user or reset link set on purpose.
NoPasswordRevert == exists => pw = latestPw
====
