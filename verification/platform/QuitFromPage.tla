---------------------------- MODULE QuitFromPage ----------------------------
(* Quit LibrePhotos in the account menu of the desktop program, the page     *)
(* that stays open, the tray icon and the next double-click.                 *)
(* api/views/desktop_app.py QuitDesktopAppView; librephotos/standalone.py    *)
(* Startup.quit, show_closing, close, _already_running,                      *)
(* _wait_for_other_instance; librephotos/tray.py set_status, close_down;     *)
(* api/views/health.py; apps/frontend: backendTrouble.ts,                    *)
(* useBackendStatus.ts, useQuitDesktopApp.ts, backendStatusCopy.ts.          *)
(* old : the process that is quit. "up", "answers" (it closes, its server    *)
(*       finishes open requests), "silent" (its workers and services end),   *)
(*       "gone".                                                             *)
(* new : the next process. "none", "waits" (a second start), "up".           *)
(* page: "app", "asks" (Quit LibrePhotos now?), "sent", "closed" (LibrePhotos *)
(*       is closed), "trouble" (LibrePhotos is not answering).               *)
(* tray: the status the icon shows; "none": no icon.                         *)
(* shown: the last double-click opened this process' address.                *)
(* job : photos are being read. yes: the user said Quit in the question.     *)
(* late: the start's last status text is still on its way to the tray.       *)
(* ReadyKnowsClosing : /api/healthz/ready/ answers 503 while it closes.      *)
(* StartKnowsClosing : /api/healthz says closing, and a second start waits.  *)
(* TrayKeepsClosing  : a status set after close_down is ignored.             *)
(* TrayStaysToTheEnd : the icon goes in Startup.close, after _shutdown.      *)
(* PageNoticesClosed : the page says closed although the answer was lost.    *)
(* AsksAboutJob      : 409 job_running without force.                        *)
(* Before 1.8.0 the icon went first and a second start opened the address    *)
(* of a program that was closing.                                            *)
CONSTANTS ReadyKnowsClosing, StartKnowsClosing, TrayKeepsClosing,
          TrayStaysToTheEnd, PageNoticesClosed, AsksAboutJob
VARIABLES old, new, page, tray, shown, job, yes, late
vars == <<old, new, page, tray, shown, job, yes, late>>

TypeOK == /\ old \in {"up", "answers", "silent", "gone"}
          /\ new \in {"none", "waits", "up"}
          /\ page \in {"app", "asks", "sent", "closed", "trouble"}
          /\ tray \in {"running", "closing", "none"}
          /\ shown \in {"nothing", "old", "new"}
          /\ job \in BOOLEAN /\ yes \in BOOLEAN /\ late \in BOOLEAN
Init == /\ old = "up" /\ new = "none" /\ page = "app" /\ tray = "running"
        /\ shown = "nothing" /\ job \in BOOLEAN /\ yes = FALSE /\ late = TRUE

Closes == old' = "answers" /\ tray' = IF TrayStaysToTheEnd THEN "closing" ELSE "none"

(* The answer is sent after Startup.quit; the connection may break first.    *)
AskToQuit ==
  /\ page = "app" /\ old = "up"
  /\ IF AsksAboutJob /\ job /\ ~yes
     THEN page' = "asks" /\ UNCHANGED <<old, tray>>
     ELSE Closes /\ page' = "sent"
  /\ UNCHANGED <<new, shown, job, yes, late>>
Confirm == /\ page = "asks" /\ old = "up" /\ yes' = TRUE /\ page' = "app"
           /\ UNCHANGED <<old, new, tray, shown, job, late>>
Answer == /\ page = "sent" /\ old = "answers" /\ page' = "closed"
          /\ UNCHANGED <<old, new, tray, shown, job, yes, late>>
LostAnswer == /\ page = "sent" /\ page' = "trouble"
              /\ UNCHANGED <<old, new, tray, shown, job, yes, late>>
JobStarts == /\ ~job /\ old = "up" /\ job' = TRUE
             /\ UNCHANGED <<old, new, page, tray, shown, yes, late>>

ServerEnds == /\ old = "answers" /\ old' = "silent"
              /\ UNCHANGED <<new, page, tray, shown, job, yes, late>>
ProcessEnds == /\ old = "silent" /\ old' = "gone" /\ tray' = "none"
               /\ UNCHANGED <<new, page, shown, job, yes, late>>
LateStatus == /\ late /\ late' = FALSE
              /\ tray' = IF tray = "none" \/ (TrayKeepsClosing /\ tray = "closing")
                         THEN tray ELSE "running"
              /\ UNCHANGED <<old, new, page, shown, job, yes>>

OldIsReady == old = "up" \/ (old = "answers" /\ ~ReadyKnowsClosing)
Poll == /\ page \in {"closed", "trouble"}
        /\ \/ (OldIsReady \/ new = "up") /\ page' = "app"
           \/ ~OldIsReady /\ new # "up" /\ PageNoticesClosed /\ page' = "closed"
        /\ UNCHANGED <<old, new, tray, shown, job, yes, late>>

Click == /\ shown # "new" /\ new = "none" /\ new' = "waits"
         /\ UNCHANGED <<old, page, tray, shown, job, yes, late>>
OpensOther == /\ new = "waits" /\ (old = "up" \/ (old = "answers" /\ ~StartKnowsClosing))
              /\ new' = "none" /\ shown' = "old"
              /\ UNCHANGED <<old, page, tray, job, yes, late>>
TakesOver == /\ new = "waits" /\ old = "gone" /\ new' = "up" /\ shown' = "new"
             /\ UNCHANGED <<old, page, tray, job, yes, late>>

Next == AskToQuit \/ Confirm \/ Answer \/ LostAnswer \/ JobStarts \/ ServerEnds
        \/ ProcessEnds \/ LateStatus \/ Poll \/ Click \/ OpensOther \/ TakesOver
Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Answer \/ LostAnswer) /\ WF_vars(ServerEnds) /\ WF_vars(ProcessEnds)
        /\ WF_vars(LateStatus) /\ WF_vars(Poll) /\ WF_vars(OpensOther \/ TakesOver)

(* The page goes on only with a LibrePhotos that stays.                      *)
GoesOnForGood == [][(page \in {"closed", "trouble"} /\ page' = "app")
                      => (new = "up" \/ old = "up")]_vars
(* After a quit the open page says that LibrePhotos is closed, or is back.   *)
SaysClosed == (page = "sent") ~> (page \in {"closed", "app"})
(* Once it runs again the page goes on by itself.                            *)
GoesOn == (new = "up" /\ page # "app") ~> (page = "app")
(* A double-click never opens the address of a program that is closing.      *)
NeverOpensClosing == [][new = "waits" /\ new' = "none" => old = "up"]_vars
(* The icon is there until every process has ended, and says so.             *)
TrayTells == old \in {"answers", "silent"} => tray = "closing"
(* Work is only stopped after the question.                                  *)
StopsWorkOnlyAfterYes == [][page = "app" /\ page' = "sent" /\ job => yes]_vars
=============================================================================
