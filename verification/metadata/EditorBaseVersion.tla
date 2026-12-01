------------------------- MODULE EditorBaseVersion -------------------------
(* Two editors on one photo (two tabs, or a tab and another client) saving
   over each other (api/editing/renditions.py save_edit, the web editor's
   useEditorPersistence.ts).

   Open(t)        the editor loads the edit: GET /api/photos/<id>/edit/,
                  its version is the tab's base.
   Send(t)        Save: PUT with the tab's recipe and, with BaseCheck,
                  base_version.
   Store(t)       _store, one transaction under the PhotoEdit row lock
                  (select_for_update on PostgreSQL, BEGIN IMMEDIATE on
                  SQLite): with BaseCheck a stored version other than the
                  base is refused (409 edit_moved_on, whose entry names the
                  stored version); else the recipe is stored, version + 1,
                  and the editor closes.
   Rotate         rotate_edit or render_again: a new version under the lock.
   Replace(t)     the "Replace the edit saved elsewhere?" dialog's Replace
                  with mine: the save is sent again, with ReplaceOnSeen on
                  the version the 409 named, otherwise without base_version.
   KeepEditing(t) the dialog's Keep editing: the base stays the version the
                  editor opened on, so the next Save is asked about again.
                  With AdoptOnAsk (the first version of this fix) the 409
                  already moved the base to the named version.

   `known[t]` is every version the tab's user chose to replace: the one it
   opened, or the one named by a 409 they answered with Replace with mine.
   A store that replaces any other version loses that edit without anyone
   choosing it. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Tabs, MaxVer, BaseCheck, ReplaceOnSeen, AdoptOnAsk

VARIABLES ver, pc, base, known, lost, named

vars == <<ver, pc, base, known, lost, named>>

Init ==
  /\ ver = 0 /\ pc = [t \in Tabs |-> "closed"]
  /\ base = [t \in Tabs |-> 0] /\ known = [t \in Tabs |-> {}] /\ lost = FALSE
  /\ named = [t \in Tabs |-> 0]

Open(t) ==
  /\ pc[t] = "closed" /\ ver < MaxVer
  /\ pc' = [pc EXCEPT ![t] = "open"]
  /\ base' = [base EXCEPT ![t] = ver]
  /\ known' = [known EXCEPT ![t] = {ver}]
  /\ UNCHANGED <<ver, lost, named>>

Send(t) ==
  /\ pc[t] = "open"
  /\ pc' = [pc EXCEPT ![t] = "sent"]
  /\ UNCHANGED <<ver, base, known, lost, named>>

Store(t) ==
  /\ pc[t] \in {"sent", "forced"} /\ ver < MaxVer
  /\ IF BaseCheck /\ pc[t] = "sent" /\ ver # base[t]
       THEN /\ pc' = [pc EXCEPT ![t] = "asked"]
            /\ named' = [named EXCEPT ![t] = ver]
            /\ base' = IF AdoptOnAsk THEN [base EXCEPT ![t] = ver] ELSE base
            /\ UNCHANGED <<ver, lost, known>>
       ELSE /\ lost' = (lost \/ ver \notin known[t])
            /\ ver' = ver + 1
            /\ pc' = [pc EXCEPT ![t] = "closed"]
            /\ UNCHANGED <<known, base, named>>

Rotate ==
  /\ ver < MaxVer
  /\ ver' = ver + 1
  /\ UNCHANGED <<pc, base, known, lost, named>>

Replace(t) ==
  /\ pc[t] = "asked"
  /\ pc' = [pc EXCEPT ![t] = IF ReplaceOnSeen THEN "sent" ELSE "forced"]
  /\ base' = [base EXCEPT ![t] = named[t]]
  /\ known' = [known EXCEPT ![t] = known[t] \cup {named[t]}]
  /\ UNCHANGED <<ver, lost, named>>

KeepEditing(t) ==
  /\ pc[t] = "asked"
  /\ pc' = [pc EXCEPT ![t] = "open"]
  /\ UNCHANGED <<ver, base, known, lost, named>>

Next ==
  \/ \E t \in Tabs : Open(t) \/ Send(t) \/ Store(t) \/ Replace(t) \/ KeepEditing(t)
  \/ Rotate

Spec == Init /\ [][Next]_vars

TypeOK == ver \in 0..MaxVer /\ lost \in BOOLEAN

NoUnseenOverwrite == ~lost
=============================================================================
