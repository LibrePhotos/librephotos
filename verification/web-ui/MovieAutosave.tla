---------------------------- MODULE MovieAutosave ----------------------------
(***************************************************************************)
(* The editors' autosave (videoeditor/persistence/autosave.ts,            *)
(* autosaveState.ts) against PUT /api/movies/<id>/ with base_version, and  *)
(* another tab that saves the same movie. The photo book editor            *)
(* (photobook/editor/useBookEditor.ts, bookSaver.ts) runs the same machine *)
(* against PUT /api/photo-books/<id>/ (409 photo_book_moved_on).           *)
(*                                                                         *)
(* Edit        edit(draft): the document changed (autosaveReducer edited). *)
(* Send        the debounce timer, a retry or flush() calls send(): only   *)
(*             when canSend (nothing in flight, no conflict, unsaved).     *)
(* Accept      the server stores the draft when base_version is its        *)
(*             version, and answers the new version.                      *)
(* Refuse      409 movie_moved_on (photo_book_moved_on) with the stored    *)
(*             version.                                                    *)
(* Lose        the request or its answer is lost: the save failed.         *)
(* Answer      the answer reaches send()'s then: saved, conflicted or      *)
(*             failed.                                                     *)
(* Other       another tab saves the movie.                                *)
(* Replace     the user keeps this tab's version: replace(), base becomes  *)
(*             the stored version and the save goes again.                 *)
(* Reload      the user takes the stored version: reloaded(draft, v).      *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxEdits, MaxOther, MaxVersion, SavedTakesLatest, AutoReplace

None == 0
Me == "me"
They == "other"

VARIABLES rev, savedRev, base, inFlight, failed, conflict, stored,
          version, content, local, request, reply, others, approved, silent, stale, answered

vars == <<rev, savedRev, base, inFlight, failed, conflict, stored,
          version, content, local, request, reply, others, approved, silent, stale, answered>>

Draft(by, r) == [by |-> by, rev |-> r]

Init ==
  /\ rev = 0 /\ savedRev = 0 /\ base = 1 /\ inFlight = None
  /\ failed = FALSE /\ conflict = FALSE /\ stored = 0
  /\ version = 1 /\ content = Draft(Me, 0) /\ local = Draft(Me, 0)
  /\ request = "none" /\ reply = "none" /\ others = 0
  /\ approved = 0 /\ silent = FALSE /\ stale = FALSE /\ answered = 0

CanSend == inFlight = None /\ ~conflict /\ rev # savedRev

Status ==
  IF conflict THEN "conflict"
  ELSE IF inFlight # None THEN "saving"
  ELSE IF rev = savedRev THEN "saved"
  ELSE IF failed THEN "failed" ELSE "unsaved"

\* autosave.ts edit -> autosaveReducer "edited"
Edit ==
  /\ rev < MaxEdits
  /\ rev' = rev + 1 /\ local' = Draft(Me, rev + 1)
  /\ UNCHANGED <<savedRev, base, inFlight, failed, conflict, stored, version, content,
                 request, reply, others, approved, silent, stale, answered>>

\* autosave.ts send: dispatch "sent", options.save(draft, base)
Send ==
  /\ CanSend /\ request = "none" /\ reply = "none"
  /\ inFlight' = rev /\ failed' = FALSE /\ request' = "sent"
  /\ UNCHANGED <<rev, savedRev, base, conflict, stored, version, content, local,
                 reply, others, approved, silent, stale, answered>>

\* the server: PUT with base_version = the stored version
Accept ==
  /\ request = "sent" /\ base = version
  /\ version' = version + 1 /\ content' = Draft(Me, inFlight)
  /\ silent' = (silent \/ (content.by = They /\ approved # version))
  /\ request' = "none" /\ reply' = "saved" /\ stale' = FALSE /\ answered' = version + 1
  /\ UNCHANGED <<rev, savedRev, base, inFlight, failed, conflict, stored, local, others, approved>>

\* the server: 409 movie_moved_on naming the stored version
Refuse ==
  /\ request = "sent" /\ base # version
  /\ request' = "none" /\ reply' = "conflict"
  /\ UNCHANGED <<rev, savedRev, base, inFlight, failed, conflict, stored, version, content,
                 local, others, approved, silent, stale, answered>>

\* fetch rejects: the request or its answer is lost (outcomeOfError "network")
Lose ==
  /\ request = "sent" \/ reply # "none"
  /\ request' = "none" /\ reply' = "lost"
  /\ UNCHANGED <<rev, savedRev, base, inFlight, failed, conflict, stored, version, content,
                 local, others, approved, silent, stale, answered>>

LoseAfterStore ==
  /\ request = "sent" /\ base = version
  /\ version' = version + 1 /\ content' = Draft(Me, inFlight)
  /\ silent' = (silent \/ (content.by = They /\ approved # version))
  /\ request' = "none" /\ reply' = "lost" /\ stale' = FALSE
  /\ UNCHANGED <<rev, savedRev, base, inFlight, failed, conflict, stored, local, others, approved, answered>>

\* send()'s then: dispatch saved / conflicted / failed
Answer ==
  /\ reply \in {"saved", "conflict", "lost"} /\ inFlight # None
  /\ reply' = "none" /\ inFlight' = None
  /\ IF reply = "saved"
       THEN /\ savedRev' = IF SavedTakesLatest THEN rev ELSE inFlight
            /\ base' = answered
            /\ UNCHANGED <<failed, conflict, stored, approved>>
     ELSE IF reply = "conflict"
       THEN IF AutoReplace
              THEN /\ base' = version
                   /\ UNCHANGED <<savedRev, failed, conflict, stored, approved>>
              ELSE /\ conflict' = TRUE /\ stored' = version
                   /\ UNCHANGED <<savedRev, base, failed, approved>>
     ELSE /\ failed' = TRUE
          /\ UNCHANGED <<savedRev, base, conflict, stored, approved>>
  /\ UNCHANGED <<rev, version, content, local, request, others, silent, stale, answered>>

\* another tab's PUT
Other ==
  /\ others < MaxOther
  /\ others' = others + 1 /\ version' = version + 1 /\ content' = Draft(They, others + 1)
  /\ stale' = TRUE
  /\ UNCHANGED <<rev, savedRev, base, inFlight, failed, conflict, stored, local,
                 request, reply, approved, silent, answered>>

\* autosave.ts replace -> autosaveReducer "replace", then send
Replace ==
  /\ conflict
  /\ conflict' = FALSE /\ base' = stored /\ approved' = stored
  /\ UNCHANGED <<rev, savedRev, inFlight, failed, stored, version, content, local,
                 request, reply, others, silent, stale, answered>>

\* the editor loads the stored movie, autosave.ts reloaded
Reload ==
  /\ conflict
  /\ conflict' = FALSE /\ base' = version /\ local' = content /\ approved' = version
  /\ savedRev' = rev /\ failed' = FALSE /\ stale' = FALSE
  /\ UNCHANGED <<rev, inFlight, stored, version, content, request, reply, others, silent, answered>>

Next == Edit \/ Send \/ Accept \/ Refuse \/ Lose \/ LoseAfterStore \/ Answer \/ Other \/ Replace \/ Reload

Spec == Init /\ [][Next]_vars

Bounded == version <= MaxVersion

TypeOK ==
  /\ rev \in 0..MaxEdits /\ savedRev \in 0..MaxEdits
  /\ inFlight \in 0..MaxEdits
  /\ failed \in BOOLEAN /\ conflict \in BOOLEAN /\ silent \in BOOLEAN /\ stale \in BOOLEAN
  /\ request \in {"none", "sent"} /\ reply \in {"none", "saved", "conflict", "lost"}
  /\ answered \in Nat
  /\ Status \in {"saved", "saving", "unsaved", "failed", "conflict"}

OneInFlight == request = "sent" => inFlight # None

SavedMeansStored ==
  (Status = "saved" /\ ~stale) => content = local

NoSilentOverwrite == ~silent

=============================================================================
