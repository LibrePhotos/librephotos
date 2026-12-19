------------------------------ MODULE WindowKey ------------------------------
(* A window LibrePhotos just opened, with its key, beside a tab from before   *)
(* that was waiting on "LibrePhotos is closed" and loads again by itself.     *)
(* Both find the sign-in from before the start, which is over where the       *)
(* computer asks each time.                                                   *)
(* api_client/session.ts expireSession, beginLogout, sessionChangedElsewhere; *)
(* api_client/ownWindow.ts takeWindowAddress;                                 *)
(* components/auth/useOpenKeyEntry.ts; useEnterOwnComputerMutation.           *)
(* cookie: the sign-in of the browser: "old", "none" or "good".               *)
(* page[t]: "load", "app" or "login". shown[t]: the tab shows somebody.       *)
(* heard[t]: messages of the other tab, oldest first. key: the window has it. *)
(* out: somebody clicked Log out. back: the key signed in after that.         *)
(* KeepsKey: a sign-in that ran out in the other tab leaves the key.          *)
(* LogoutForgets: Log out in the other tab takes it.                          *)
EXTENDS Sequences
CONSTANTS KeepsKey, LogoutForgets
VARIABLES cookie, page, shown, heard, key, out, back
vars == <<cookie, page, shown, heard, key, out, back>>

Tabs == {"window", "before"}
Other(t) == IF t = "window" THEN "before" ELSE "window"

TypeOK == /\ cookie \in {"old", "none", "good"}
          /\ page \in [Tabs -> {"load", "app", "login"}]
          /\ shown \in [Tabs -> BOOLEAN]
          /\ {key, out, back} \subseteq BOOLEAN
Init == /\ cookie = "old" /\ key = TRUE /\ out = FALSE /\ back = FALSE
        /\ page = [t \in Tabs |-> "load"]
        /\ shown = [t \in Tabs |-> TRUE]
        /\ heard = [t \in Tabs |-> <<>>]

Tell(t, what) == heard' = [heard EXCEPT ![Other(t)] = Append(@, what)]

Load(t) == /\ page[t] = "load"
           /\ page' = [page EXCEPT ![t] = IF cookie = "none" THEN "login" ELSE "app"]
           /\ shown' = [shown EXCEPT ![t] = cookie # "none"]
           /\ UNCHANGED <<cookie, heard, key, out, back>>
(* The first request of the app is refused: expireSession.                    *)
RanOut(t) == /\ page[t] = "app" /\ cookie # "good"
             /\ cookie' = "none"
             /\ page' = [page EXCEPT ![t] = "load"]
             /\ shown' = [shown EXCEPT ![t] = FALSE]
             /\ Tell(t, "ran out")
             /\ UNCHANGED <<key, out, back>>
LogOut(t) == /\ page[t] = "app" /\ ~out
             /\ cookie' = "none" /\ out' = TRUE
             /\ page' = [page EXCEPT ![t] = "load"]
             /\ shown' = [shown EXCEPT ![t] = FALSE]
             /\ key' = (key /\ t # "window")
             /\ Tell(t, "log out")
             /\ UNCHANGED back
Enter == /\ page["window"] = "login" /\ key /\ heard["window"] = <<>>
         /\ key' = FALSE /\ cookie' = "good" /\ back' = (back \/ out)
         /\ page' = [page EXCEPT !["window"] = "app"]
         /\ shown' = [shown EXCEPT !["window"] = TRUE]
         /\ Tell("window", "signed in")
         /\ UNCHANGED out
Hear(t) == /\ heard[t] # <<>>
           /\ LET what == Head(heard[t]) IN
              LET same == (what = "signed in") = shown[t] IN
              /\ heard' = [heard EXCEPT ![t] = Tail(@)]
              /\ key' = (key /\ ~(/\ t = "window"
                                 /\ \/ what = "log out" /\ LogoutForgets
                                    \/ what = "ran out" /\ ~KeepsKey /\ ~same))
              /\ shown' = [shown EXCEPT ![t] = what = "signed in"]
              /\ page' = IF same THEN page ELSE [page EXCEPT ![t] = "load"]
           /\ UNCHANGED <<cookie, out, back>>

Next == Enter \/ \E t \in Tabs : Load(t) \/ RanOut(t) \/ LogOut(t) \/ Hear(t)
Spec == /\ Init /\ [][Next]_vars /\ WF_vars(Enter)
        /\ \A t \in Tabs : WF_vars(Load(t)) /\ WF_vars(RanOut(t)) /\ WF_vars(Hear(t))

(* After Log out nobody comes in again with a key that was not used yet.      *)
LoggedOutStaysOut == ~back
(* The window LibrePhotos opened shows the photos.                            *)
WindowOpens == <>((page["window"] = "app" /\ cookie = "good") \/ out)
(* So does the tab from before, once the window is signed in.                 *)
TabGoesOn == <>((page["before"] = "app" /\ cookie = "good") \/ out)
=============================================================================
