---- MODULE LibraryPageGrants ----
\* "The share's switches decide which fields the viewer gets, for every photo
\* of that owner" (apps/backend/api/sharing/grants.py): a recipient never gets
\* a photo of a shared library with no redaction at all, and gets its location
\* only when the owner had that switch on at some moment of the request.
\*
\* One owner shares their library with viewer V. Requests r are V's reads of
\* a day page of that library (GET /api/days/<id>/photos/?library=<owner> or
\* ?libraries=true, api/views/days.py, api/views/legacy_date_albums.py):
\*   Step1, Step2 : the read of the shares and the read of the photos, in the
\*                  order of Mode. Each is its own autocommitted query: READ
\*                  COMMITTED on PostgreSQL, a statement snapshot on SQLite.
\*   Serialize(r) : PhotoSummarySerializer with the grants read. No grant:
\*                  "code" and "grantsFirst" show the row unredacted,
\*                  "fixed" redacts it as LibraryGrant() (LibraryViewLookup).
\* Mode = "fixed" is the code: library_view and own_view read the shares first
\* (library_share, timeline_shares), filter the photos by the owner ids read
\* (library_photos_q) and hand the same grants to the serializer
\* (TimelineView.grants, LIBRARY_GRANTS).
\* Mode = "code" is the code before this fix: the photos through a subquery on
\* the live share rows, then the grants on the first row the serializer
\* renders (GrantLookup.for_owner -> received_grants).
\* Mode = "grantsFirst" is a mutation: the grants read first, the photos still
\* through the live subquery, no grant still unredacted.
\* LiveRows = TRUE (with "fixed"): the photos through the live share rows, as a
\* view that reaches photos some other way would; a row whose owner is missing
\* from the shares read is then redacted as LibraryGrant(), the fail-closed
\* default of LibraryViewLookup.
\* Environment: Leave (the recipient leaves or the owner stops sharing),
\* Share (shared again, switches off), FlipOn/FlipOff (share_location), and
\* Crash(r) with a retry r2.
EXTENDS Naturals

CONSTANTS Mode, LiveRows, MaxOps, R

VARIABLES share, ops, pc, rows, snap, out, seenOn
vars == <<share, ops, pc, rows, snap, out, seenOn>>

Shares == {"none", "off", "on"}
Outs == {"pending", "nothing", "redacted", "withLocation", "full"}

Init ==
  /\ share = "off"
  /\ ops = 0
  /\ pc = [r \in R |-> "idle"]
  /\ rows = [r \in R |-> FALSE]
  /\ snap = [r \in R |-> "unread"]
  /\ out = [r \in R |-> "pending"]
  /\ seenOn = [r \in R |-> FALSE]

Running(r) == pc[r] \in {"step1", "step2", "step3"}

Track(s) == [r \in R |-> seenOn[r] \/ (Running(r) /\ s = "on")]

Start(r) ==
  /\ pc[r] = "idle"
  /\ \A q \in R : q # r => pc[q] \in {"done", "dead", "idle"}
  /\ (r = "r2" => pc["r1"] = "dead")
  /\ pc' = [pc EXCEPT ![r] = "step1"]
  /\ seenOn' = [seenOn EXCEPT ![r] = share = "on"]
  /\ UNCHANGED <<share, ops, rows, snap, out>>

PhotosThroughLiveShare == share # "none"

Step1(r) ==
  /\ pc[r] = "step1"
  /\ IF Mode = "code"
       THEN /\ rows' = [rows EXCEPT ![r] = PhotosThroughLiveShare] /\ UNCHANGED snap
       ELSE /\ snap' = [snap EXCEPT ![r] = share] /\ UNCHANGED rows
  /\ pc' = [pc EXCEPT ![r] = "step2"]
  /\ UNCHANGED <<share, ops, out, seenOn>>

Step2(r) ==
  /\ pc[r] = "step2"
  /\ CASE Mode = "code" ->
            /\ snap' = [snap EXCEPT ![r] = share] /\ UNCHANGED rows
       [] Mode = "grantsFirst" ->
            /\ rows' = [rows EXCEPT ![r] = PhotosThroughLiveShare] /\ UNCHANGED snap
       [] Mode = "fixed" ->
            /\ rows' = [rows EXCEPT ![r] =
                         IF LiveRows THEN PhotosThroughLiveShare ELSE snap[r] # "none"]
            /\ UNCHANGED snap
  /\ pc' = [pc EXCEPT ![r] = "step3"]
  /\ UNCHANGED <<share, ops, out, seenOn>>

Rendered(r) ==
  IF ~rows[r] THEN "nothing"
  ELSE IF snap[r] = "none"
         THEN (IF Mode = "fixed" THEN "redacted" ELSE "full")
       ELSE IF snap[r] = "on" THEN "withLocation" ELSE "redacted"

Serialize(r) ==
  /\ pc[r] = "step3"
  /\ out' = [out EXCEPT ![r] = Rendered(r)]
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<share, ops, rows, snap, seenOn>>

Crash(r) ==
  /\ Running(r)
  /\ pc' = [pc EXCEPT ![r] = "dead"]
  /\ UNCHANGED <<share, ops, rows, snap, out, seenOn>>

Owner(s) ==
  /\ ops < MaxOps
  /\ share' = s
  /\ ops' = ops + 1
  /\ seenOn' = Track(s)
  /\ UNCHANGED <<pc, rows, snap, out>>

Leave == share # "none" /\ Owner("none")
Share == share = "none" /\ Owner("off")
FlipOn == share = "off" /\ Owner("on")
FlipOff == share = "on" /\ Owner("off")

Next ==
  \/ Leave \/ Share \/ FlipOn \/ FlipOff
  \/ \E r \in R : Start(r) \/ Step1(r) \/ Step2(r) \/ Serialize(r) \/ Crash(r)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ share \in Shares
  /\ ops \in 0..MaxOps
  /\ pc \in [R -> {"idle", "step1", "step2", "step3", "done", "dead"}]
  /\ snap \in [R -> Shares \cup {"unread"}]
  /\ out \in [R -> Outs]

NoUnredactedRow == \A r \in R : out[r] # "full"

LocationOnlyWhenShared == \A r \in R : out[r] = "withLocation" => seenOn[r]
====
