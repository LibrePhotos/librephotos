---- MODULE TagCount ----
\* Promise (models/tag.py:16-20, 57-71): a tag's stored photo_count is the
\* number of its visible photos, the one its tile shows and the sync feed
\* sends (SYNCED_FIELDS). Stated as: once nothing runs, photo_count equals
\* the number of linked photos.
\*
\* tag.photos.add(p) (views/tags.py:265, tag.py:157) runs in one
\* transaction.atomic(savepoint=False) (Django's ManyRelatedManager.add):
\*  Insert  the through row (visible to its own transaction only)
\*  Count   post_add receiver update_tag_photo_count: tag.photos.filter().count()
\*  Save    tag.save(update_fields=["photo_count"])
\*  Commit
\* PostgreSQL, READ COMMITTED: Count sees the committed rows plus its own.
\* SQLite: the IMMEDIATE transaction holds the write lock from its first
\* write to its commit, so the four steps of two adds do not interleave.
\* Lock = "before_count": the fix, as the code has it now:
\* Tag.objects.select_for_update() on the tags, in pk order, in the receiver
\* right before counting (on PostgreSQL the count of the
\* second locker then sees the first's commit). Lock = "after_count":
\* mutation of the fix, the lock taken after the count was read.
EXTENDS Naturals, FiniteSets

CONSTANTS Adders, Db, Lock

VARIABLES committed, count, pc, seen, holder

vars == <<committed, count, pc, seen, holder>>

TypeOK ==
  /\ committed \subseteq Adders
  /\ count \in 0..Cardinality(Adders)
  /\ pc \in [Adders -> {"insert", "count", "lock", "save", "commit", "done"}]
  /\ seen \in [Adders -> 0..Cardinality(Adders)]
  /\ holder \in Adders \cup {"none"}

Init ==
  /\ committed = {}
  /\ count = 0
  /\ pc = [a \in Adders |-> "insert"]
  /\ seen = [a \in Adders |-> 0]
  /\ holder = "none"

Open(a) == pc[a] \in {"count", "lock", "save", "commit"}
SqliteFree(a) == Db = "sqlite" => \A b \in Adders : b # a => ~Open(b)

Insert(a) ==
  /\ pc[a] = "insert" /\ SqliteFree(a)
  /\ pc' = [pc EXCEPT ![a] = IF Lock = "before_count" THEN "lock" ELSE "count"]
  /\ UNCHANGED <<committed, count, seen, holder>>

TakeLock(a) ==
  /\ pc[a] = "lock" /\ holder = "none"
  /\ holder' = a
  /\ pc' = [pc EXCEPT ![a] = IF Lock = "before_count" THEN "count" ELSE "save"]
  /\ UNCHANGED <<committed, count, seen>>

Count(a) ==
  /\ pc[a] = "count"
  /\ seen' = [seen EXCEPT ![a] = Cardinality(committed \cup {a})]
  /\ pc' = [pc EXCEPT ![a] = IF Lock = "after_count" THEN "lock" ELSE "save"]
  /\ UNCHANGED <<committed, count, holder>>

Save(a) ==
  /\ pc[a] = "save"
  /\ count' = seen[a]
  /\ pc' = [pc EXCEPT ![a] = "commit"]
  /\ UNCHANGED <<committed, seen, holder>>

Commit(a) ==
  /\ pc[a] = "commit"
  /\ committed' = committed \cup {a}
  /\ holder' = IF holder = a THEN "none" ELSE holder
  /\ pc' = [pc EXCEPT ![a] = "done"]
  /\ UNCHANGED <<count, seen>>

Next == \E a \in Adders : Insert(a) \/ TakeLock(a) \/ Count(a) \/ Save(a) \/ Commit(a)

Spec == Init /\ [][Next]_vars

Quiet == \A a \in Adders : pc[a] = "done"

CountMatches == Quiet => count = Cardinality(committed)
====
