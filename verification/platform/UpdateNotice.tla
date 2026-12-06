---------------------------- MODULE UpdateNotice ----------------------------
(* The notifications of a download in the tray menu.                         *)
(* api/updates/tray.py TrayUpdates.download, _install_changed;               *)
(* api/updates/install.py Installer._begin.                                  *)
(* click : "idle", "begun" (the state is downloading), "said", "done".       *)
(* worker: the download's thread. "none", "runs", "ended" (its listener has  *)
(*         said ready or could not be installed).                            *)
(* said  : the notifications in the order the user saw them.                 *)
(* SaysFirst: the thread starts after "Downloading" was said. Before 1.8.0   *)
(*            the thread started first.                                      *)
(* SayFails : the notification itself raised; the download starts anyway.    *)
EXTENDS Sequences
CONSTANTS SaysFirst, SayFails
VARIABLES click, worker, said
vars == <<click, worker, said>>

TypeOK == /\ click \in {"idle", "begun", "said"}
          /\ worker \in {"none", "runs", "ended"}
          /\ said \in {<<>>, <<"downloading">>, <<"ended">>,
                       <<"downloading", "ended">>, <<"ended", "downloading">>}
Init == click = "idle" /\ worker = "none" /\ said = <<>>

Begin == /\ click = "idle" /\ click' = "begun"
         /\ worker' = (IF SaysFirst THEN "none" ELSE "runs") /\ UNCHANGED said
Say == /\ click = "begun" /\ click' = "said"
       /\ \/ said' = Append(said, "downloading")
          \/ SayFails /\ UNCHANGED said
       /\ UNCHANGED worker
StartThread == /\ SaysFirst /\ click = "said" /\ worker = "none" /\ worker' = "runs"
               /\ UNCHANGED <<click, said>>
End == /\ worker = "runs" /\ worker' = "ended" /\ said' = Append(said, "ended")
       /\ UNCHANGED click

Next == Begin \/ Say \/ StartThread \/ End
Spec == Init /\ [][Next]_vars /\ WF_vars(Say) /\ WF_vars(StartThread) /\ WF_vars(End)

(* The last notification is never an old one.                                *)
EndIsLast == said # <<"ended", "downloading">>
(* Every click that began a download hears how it ended.                     *)
HearsTheEnd == (click = "begun") ~> (worker = "ended" /\ said[Len(said)] = "ended")
=============================================================================
