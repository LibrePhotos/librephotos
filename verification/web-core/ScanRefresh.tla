---------------------------- MODULE ScanRefresh -----------------------------
(* The timeline of an open page while scans add photos.                      *)
(*  Begin, Add, End : scan_photos on the server; End gives the newest        *)
(*            finished scan a new id (apps/backend/api/jobs/preparation.py   *)
(*            last_finished_job).                                            *)
(*  Poll    : LibraryRefresher (apps/frontend/src/components/preparation):   *)
(*            useLibraryPreparationQuery answered; nextRefresh compares it   *)
(*            with the mark and invalidates the photo lists.                 *)
(*  Send, Receive : the list is read again; an invalidation meanwhile        *)
(*            (want) starts over.                                            *)
(* Design "id": the code since 1.8.0: another finished id, and while a scan  *)
(* runs a count that has grown by half. "never": the code before. "running": *)
(* refresh when a scan seen running is over, which misses a scan that ran    *)
(* between two polls.                                                        *)
(* AtLoad: photos in the list the page loaded. EarlyEnd: a scan may end      *)
(* after that list was read and before the first poll. An empty library      *)
(* takes any finished scan as news (firstMark); one with photos does not, so *)
(* what such a scan added shows with the next refresh.                       *)
(* Left out: when a poll happens (every two seconds while a scan is open, 15 *)
(* on an empty timeline, else when the job queue changes or the window gets  *)
(* the focus); that there is one is the fairness of Poll.                    *)
EXTENDS Naturals
CONSTANTS MaxPhotos, MaxScans, Design, AtLoad, EarlyEnd
VARIABLES photos, scanning, finished, polled, mark, shown, saw, want, sent, list
vars == <<photos, scanning, finished, polled, mark, shown, saw, want, sent, list>>
None == MaxPhotos + 1

TypeOK == /\ photos \in 0..MaxPhotos /\ scanning \in BOOLEAN
          /\ finished \in 0..MaxScans /\ polled \in BOOLEAN
          /\ mark \in 0..MaxScans /\ shown \in 0..MaxPhotos /\ saw \in BOOLEAN
          /\ want \in BOOLEAN /\ sent \in 0..None /\ list \in 0..MaxPhotos

Init == /\ photos = AtLoad /\ list = AtLoad /\ scanning \in BOOLEAN /\ finished = 0
        /\ polled = FALSE /\ mark = 0 /\ shown = 0 /\ saw = FALSE
        /\ want = FALSE /\ sent = None

client == <<polled, mark, shown, saw, want, sent, list>>
Begin == /\ ~scanning /\ finished < MaxScans /\ scanning' = TRUE
         /\ UNCHANGED <<photos, finished, client>>
Add == /\ scanning /\ photos < MaxPhotos /\ photos' = photos + 1
       /\ UNCHANGED <<scanning, finished, client>>
End == /\ scanning /\ finished < MaxScans /\ (EarlyEnd \/ polled)
       /\ scanning' = FALSE /\ finished' = finished + 1
       /\ UNCHANGED <<photos, client>>

Before == IF polled \/ AtLoad = 0 THEN mark ELSE finished
Grown == scanning /\ photos >= (IF shown = 0 THEN 1 ELSE shown + 2)
Refresh == \/ Design = "id" /\ (finished # Before \/ Grown)
           \/ Design = "running" /\ saw /\ ~scanning
Poll == /\ polled' = TRUE /\ mark' = finished /\ saw' = scanning
        /\ shown' = IF finished # Before THEN 0
                    ELSE IF Refresh THEN photos ELSE shown
        /\ want' = (want \/ Refresh)
        /\ UNCHANGED <<photos, scanning, finished, sent, list>>
Send == /\ want /\ want' = FALSE /\ sent' = photos
        /\ UNCHANGED <<photos, scanning, finished, polled, mark, shown, saw, list>>
Receive == /\ sent # None /\ ~want /\ list' = sent /\ sent' = None
           /\ UNCHANGED <<photos, scanning, finished, polled, mark, shown, saw, want>>

Next == Begin \/ Add \/ End \/ Poll \/ Send \/ Receive
Spec == /\ Init /\ [][Next]_vars /\ WF_vars(End) /\ WF_vars(Poll) /\ WF_vars(Send)
        /\ WF_vars(Receive)

(* Without a reload the timeline shows every photo.                          *)
AllShown == <>[](list = photos)
=============================================================================
