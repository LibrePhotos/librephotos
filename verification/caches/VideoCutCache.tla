---------------------------- MODULE VideoCutCache ----------------------------
(* A browser playing a video whose file changes under the same URL: a trim,
   a new cut or a revert (api/views/media.py _video_response, the cached
   conversions and the video library copies).

   Change     the owner saves a trim, its cut becomes ready, or they revert:
              /media/photos/<image_hash> now serves another file, with
              another ETag (file_etag: its mtime and size; nginx's own for
              X-Accel-Redirect).
   Play       a person the video is shared with plays it. A kept copy is
              used as it is while the browser holds it fresh; with
              Revalidate (Cache-Control: private, no-cache, kept by nginx
              through X-Accel-Redirect) it asks with If-None-Match first and
              gets a 304 or the new file. Without it the response has no
              Cache-Control and the browser may hold it fresh by heuristic.
   Expire     the heuristic freshness runs out. *)
EXTENDS Naturals

CONSTANTS MaxChanges, Revalidate

VARIABLES served, kept, fresh, shown

vars == <<served, kept, fresh, shown>>

None == MaxChanges + 1

TypeOK ==
  /\ served \in 0..MaxChanges /\ kept \in 0..None
  /\ fresh \in BOOLEAN /\ shown \in 0..None

Init == served = 0 /\ kept = None /\ fresh = FALSE /\ shown = None

Change ==
  /\ served < MaxChanges
  /\ served' = served + 1 /\ shown' = None
  /\ UNCHANGED <<kept, fresh>>

Play ==
  /\ IF kept # None /\ fresh /\ ~Revalidate
       THEN /\ shown' = kept /\ UNCHANGED <<kept, fresh>>
       ELSE /\ shown' = served /\ kept' = served /\ fresh' = ~Revalidate
  /\ UNCHANGED served

Expire ==
  /\ fresh
  /\ fresh' = FALSE
  /\ UNCHANGED <<served, kept, shown>>

Next == Change \/ Play \/ Expire

Spec == Init /\ [][Next]_vars

\* What a play shows is the file the URL serves now, never an older cut.
PlayShowsServed == shown # None => shown = served
=============================================================================
