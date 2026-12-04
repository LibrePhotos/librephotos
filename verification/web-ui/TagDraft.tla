------------------------------- MODULE TagDraft -------------------------------
(***************************************************************************)
(* The tags editor of the viewer (lightbox/TagsSection.tsx) while a scan,  *)
(* another tab or the phone changes the same photo's tags.                 *)
(*                                                                         *)
(* Refetch     the page's copy of the photo's tags is the server's again.  *)
(*             At the start it is empty: the tags are still loading.       *)
(* Open        the pencil: the draft starts as the page's copy.            *)
(* Toggle(n)   the user adds tag n to the draft or takes it out.           *)
(* Elsewhere(n) the tag is added or removed elsewhere.                     *)
(* Save(ok)    one request per tag to add or remove; those of ok go        *)
(*             through, and the editor closes when all did. Adding a tag   *)
(*             the photo has and removing one it lacks change nothing.     *)
(*                                                                         *)
(* Against says what the draft is compared with to find the changes:       *)
(* "moving" the tags at the opening plus every change saved since (the     *)
(* code), "opening" only the tags at the opening, "live" the page's copy   *)
(* at that moment (the code before 1.8.0).                                 *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Names, MaxToggles, MaxChanges, Against

VARIABLES server, live, open, opening, seen, draft, meant, changes, toggles

vars == <<server, live, open, opening, seen, draft, meant, changes, toggles>>

Init ==
  /\ server \in SUBSET Names
  /\ live = {} /\ open = FALSE
  /\ opening = {} /\ seen = {} /\ draft = {}
  /\ meant = server /\ changes = 0 /\ toggles = 0

Differ(a, b) == (a \ b) \cup (b \ a)
Put(stored, names, wanted) == (stored \ names) \cup (names \cap wanted)

Refetch ==
  /\ live # server /\ live' = server
  /\ UNCHANGED <<server, open, opening, seen, draft, meant, changes, toggles>>

Open ==
  /\ ~open /\ toggles < MaxToggles /\ open' = TRUE
  /\ opening' = live /\ seen' = live /\ draft' = live
  /\ UNCHANGED <<server, live, meant, changes, toggles>>

Toggle(n) ==
  /\ open /\ toggles < MaxToggles
  /\ draft' = Differ(draft, {n}) /\ toggles' = toggles + 1
  /\ UNCHANGED <<server, live, open, opening, seen, meant, changes>>

Elsewhere(n) ==
  /\ changes < MaxChanges /\ changes' = changes + 1
  /\ server' = Differ(server, {n}) /\ meant' = Differ(meant, {n})
  /\ UNCHANGED <<live, open, opening, seen, draft, toggles>>

Base == CASE Against = "moving" -> seen [] Against = "opening" -> opening [] OTHER -> live

Sent == Differ(draft, Base)

Save(ok) ==
  /\ open
  /\ server' = Put(server, Sent \cap ok, draft)
  /\ meant' = Put(meant, Differ(draft, seen) \cap ok, draft)
  /\ seen' = Put(seen, Differ(draft, seen) \cap ok, draft)
  /\ open' = ~(Sent \subseteq ok)
  /\ UNCHANGED <<live, opening, draft, changes, toggles>>

Next ==
  \/ Refetch \/ Open
  \/ \E n \in Names : Toggle(n) \/ Elsewhere(n)
  \/ \E ok \in SUBSET Names : Save(ok)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ server \subseteq Names /\ live \subseteq Names /\ seen \subseteq Names
  /\ draft \subseteq Names /\ meant \subseteq Names /\ open \in BOOLEAN

OnlyTheUsersChanges == server = meant
=============================================================================
