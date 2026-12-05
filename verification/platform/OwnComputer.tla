----------------------------- MODULE OwnComputer -----------------------------
(* LibrePhotos without a password on one computer, and the way to other      *)
(* devices (apps/backend/api/accounts/own_computer.py, librephotos/          *)
(* open_key.py, librephotos/home_network.py).                                *)
(*  Start     : the program starts, listens on this computer only and makes  *)
(*              a new secret for its keys (OpenKeys.begin).                  *)
(*  GiveKey   : the icon, or the button on the sign-in page, opens a window  *)
(*              of the owner's browser with a fresh key (OpenKeys.issue).    *)
(*  SignUp    : the first account, with the key and without a password, or   *)
(*              with a password (SignupUserSerializer).                      *)
(*  Enter     : POST /api/own-computer/enter/ redeems the key: a normal      *)
(*              session. Only while nothing but this computer can connect.   *)
(*  Type      : the owner signs in with the password.                        *)
(*  Other     : another user of the computer, another website, a tunnel or   *)
(*              a proxy tries to come in. They reach the address, but no key *)
(*              is ever given to them.                                       *)
(*  OtherUsed : the same with a key the owner has used, from the history of  *)
(*              the browser.                                                 *)
(*  On, OnNext: "Use it on other devices": first the password and the choice *)
(*              in one transaction, then the address opens.                  *)
(*  Off, OffNext : "Only this computer": the choice, then the address.       *)
(*  Reopen    : after a start the stored choice opens the address, if there  *)
(*              is a password.                                               *)
(*  Crash     : the program ends at any moment, also inside a request.       *)
(* wanted is what the owner chose last, choice what is stored.               *)
(* Mutations: AutoSignIn lets everybody on the loopback address in.          *)
(* KeyTwice accepts a used key. Order = "address" opens before the password  *)
(* is stored, "choice" stores the choice in a step before the password.      *)
(* AsksPassword = FALSE: Reopen trusts the choice alone. Stores = FALSE: the *)
(* choice is an option of one start (--host), which the next one ignores.    *)
(* Left out: an explicit --host (no key enters then, the owner is asked for  *)
(* a password), more than one account (the same), the expiry of a key.       *)
EXTENDS Naturals
CONSTANTS MaxCrashes, MaxSwitches, AutoSignIn, KeyTwice, Order, AsksPassword, Stores
VARIABLES running, account, choice, wanted, open, key, mine, others, request, crashes, switches
vars == <<running, account, choice, wanted, open, key, mine, others, request, crashes, switches>>

TypeOK == /\ running \in BOOLEAN /\ account \in {"none", "without", "with"}
          /\ choice \in BOOLEAN /\ wanted \in BOOLEAN /\ open \in BOOLEAN
          /\ key \in {"none", "fresh", "used"} /\ mine \in BOOLEAN /\ others \in BOOLEAN
          /\ request \in {"idle", "on", "off"}
          /\ crashes \in 0..MaxCrashes /\ switches \in 0..MaxSwitches

Init == /\ running = FALSE /\ account = "none" /\ choice = FALSE /\ wanted = FALSE
        /\ open = FALSE /\ key = "none" /\ mine = FALSE /\ others = FALSE
        /\ request = "idle" /\ crashes = 0 /\ switches = 0

Start == /\ ~running /\ running' = TRUE /\ key' = "none"
         /\ UNCHANGED <<account, choice, wanted, open, mine, others, request, crashes, switches>>
GiveKey == /\ running /\ ~mine /\ key # "fresh" /\ key' = "fresh"
           /\ UNCHANGED <<running, account, choice, wanted, open, mine, others, request, crashes, switches>>
SignUp(kind) == /\ running /\ account = "none" /\ (kind = "without" => key = "fresh")
                /\ account' = kind
                /\ UNCHANGED <<running, choice, wanted, open, key, mine, others, request, crashes, switches>>
Enter == /\ running /\ key = "fresh" /\ account = "without" /\ ~open /\ ~mine
         /\ mine' = TRUE /\ key' = "used"
         /\ UNCHANGED <<running, account, choice, wanted, open, others, request, crashes, switches>>
Type == /\ running /\ account = "with" /\ ~mine /\ mine' = TRUE
        /\ UNCHANGED <<running, account, choice, wanted, open, key, others, request, crashes, switches>>
Other == /\ running /\ account = "without" /\ AutoSignIn /\ others' = TRUE
         /\ UNCHANGED <<running, account, choice, wanted, open, key, mine, request, crashes, switches>>
OtherUsed == /\ running /\ account = "without" /\ key = "used" /\ KeyTwice /\ others' = TRUE
             /\ UNCHANGED <<running, account, choice, wanted, open, key, mine, request, crashes, switches>>

On == /\ running /\ mine /\ request = "idle" /\ ~wanted /\ switches < MaxSwitches
      /\ switches' = switches + 1 /\ wanted' = TRUE /\ request' = "on"
      /\ account' = IF Order = "password" THEN "with" ELSE account
      /\ choice' = (Stores /\ Order \in {"password", "choice"})
      /\ open' = (Order = "address")
      /\ UNCHANGED <<running, key, mine, others, crashes>>
OnNext == /\ request = "on" /\ request' = "idle" /\ account' = "with"
          /\ open' = TRUE /\ choice' = Stores
          /\ UNCHANGED <<running, wanted, key, mine, others, crashes, switches>>
Off == /\ running /\ mine /\ request = "idle" /\ wanted
       /\ wanted' = FALSE /\ choice' = FALSE /\ request' = "off"
       /\ UNCHANGED <<running, account, open, key, mine, others, crashes, switches>>
OffNext == /\ request = "off" /\ request' = "idle" /\ open' = FALSE
           /\ UNCHANGED <<running, account, choice, wanted, key, mine, others, crashes, switches>>
Reopen == /\ running /\ request = "idle" /\ choice /\ ~open
          /\ (AsksPassword => account = "with") /\ open' = TRUE
          /\ UNCHANGED <<running, account, choice, wanted, key, mine, others, request, crashes, switches>>
Crash == /\ running /\ crashes < MaxCrashes /\ crashes' = crashes + 1
         /\ running' = FALSE /\ open' = FALSE /\ request' = "idle" /\ key' = "none"
         /\ UNCHANGED <<account, choice, wanted, mine, others, switches>>

Next == \/ Start \/ GiveKey \/ SignUp("without") \/ SignUp("with") \/ Enter \/ Type
        \/ Other \/ OtherUsed \/ On \/ OnNext \/ Off \/ OffNext \/ Reopen \/ Crash
Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Start) /\ WF_vars(GiveKey) /\ WF_vars(Enter) /\ WF_vars(Type)
        /\ WF_vars(OnNext) /\ WF_vars(OffNext) /\ WF_vars(Reopen)

(* The address is never open for other devices while there is no password.  *)
PasswordFirst == open => account = "with"
(* Without a password only the owner's own browser gets in.                  *)
NobodyElse == ~others
(* The owner is never locked out.                                            *)
OwnerGetsIn == (account # "none") ~> mine
(* The last choice holds, also after a crash and at the next start.          *)
ChoiceHolds == /\ wanted ~> (open \/ ~wanted)
               /\ ~wanted ~> (~open \/ wanted)
=============================================================================
