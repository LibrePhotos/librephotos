----------------------------- MODULE CaptionDetail -----------------------------
(* One photo open in the viewer: the cached details, the answers of the server *)
(* and a caption saved on the phone.                                          *)
(* Code: apps/mobile/src/features/viewer/usePhotoDetail.ts fetchIntoCache,     *)
(* packages/local-db/src/queries/detail.ts putPhotoDetail, setCachedCaptionSql *)
(* and captionSentSql, apps/mobile/src/mutations/actions.ts captionPhoto and   *)
(* outbox.ts deleteOutboxRow.                                                  *)
(* Captions are numbered in the order they came into being, 1 on the server at *)
(* the start. Sending one replaces every caption the server had before.        *)
EXTENDS Naturals
CONSTANTS CacheShown,     \* the code: the screen shows the cached row, not the last answer
          CompareRequest, \* the code: an answer asked for before the cached row is ignored
          OverlayUnsent,  \* the code: a caption still to be sent goes on top of an answer
          SentCounts,     \* the code: sending a caption makes the cached row newer
          MaxCaptions, MaxFetches
VARIABLES server, cache, cacheAt, answer, queued, fetch, askedAt, clock, born, replaced, fetches
vars == <<server, cache, cacheAt, answer, queued, fetch, askedAt, clock, born, replaced, fetches>>

TypeOK ==
  /\ server \in 1..MaxCaptions /\ cache \in 0..MaxCaptions /\ answer \in 0..MaxCaptions
  /\ queued \in 0..MaxCaptions /\ fetch \in 0..MaxCaptions /\ born \in 1..MaxCaptions
  /\ replaced \subseteq 1..MaxCaptions /\ fetches \in 0..MaxFetches
  /\ cacheAt \in Nat /\ askedAt \in Nat /\ clock \in Nat

\* 0 stands for nothing: no cached row, no answer, no caption to send, no request.
Init ==
  /\ server = 1 /\ cache = 0 /\ cacheAt = 0 /\ answer = 0 /\ queued = 0
  /\ fetch = 0 /\ askedAt = 0 /\ clock = 1 /\ born = 1 /\ replaced = {} /\ fetches = 0

Ask ==
  /\ fetch = 0 /\ fetches < MaxFetches /\ fetches' = fetches + 1
  /\ fetch' = server /\ askedAt' = clock /\ clock' = clock + 1
  /\ UNCHANGED <<server, cache, cacheAt, answer, queued, born, replaced>>

Receive ==
  /\ fetch # 0 /\ fetch' = 0 /\ answer' = fetch
  /\ IF CompareRequest /\ cache # 0 /\ askedAt <= cacheAt
     THEN UNCHANGED <<cache, cacheAt>>
     ELSE /\ cache' = IF OverlayUnsent /\ queued # 0 THEN queued ELSE fetch
          /\ cacheAt' = askedAt
  /\ UNCHANGED <<server, queued, askedAt, clock, born, replaced, fetches>>

\* captionPhoto: the cached row and the outbox row in one batch.
Save ==
  /\ cache # 0 /\ queued = 0 /\ born < MaxCaptions /\ born' = born + 1
  /\ queued' = born' /\ cache' = born' /\ cacheAt' = clock /\ clock' = clock + 1
  /\ replaced' = replaced \cup (1..born)
  /\ UNCHANGED <<server, answer, fetch, askedAt, fetches>>

Send ==
  /\ queued # 0 /\ server' = queued /\ queued' = 0 /\ clock' = clock + 1
  /\ cacheAt' = IF SentCounts THEN clock ELSE cacheAt
  /\ replaced' = replaced \cup {c \in 1..born : c # queued}
  /\ UNCHANGED <<cache, answer, fetch, askedAt, born, fetches>>

WebSave ==
  /\ born < MaxCaptions /\ born' = born + 1 /\ server' = born'
  /\ UNCHANGED <<cache, cacheAt, answer, queued, fetch, askedAt, clock, replaced, fetches>>

Next == Ask \/ Receive \/ Save \/ Send \/ WebSave
Spec == Init /\ [][Next]_vars

Shown == IF CacheShown THEN (IF cache # 0 THEN cache ELSE answer)
         ELSE (IF answer # 0 THEN answer ELSE cache)

\* Once a caption is saved on the phone, the viewer never shows an older one.
SavedCaptionStays == Shown \notin replaced
===============================================================================
