----------------------------- MODULE PortShare -----------------------------
(* One port, two sockets of the same program on Linux: 127.0.0.1 for this    *)
(* computer and 0.0.0.0 for the others.                                      *)
(* librephotos/web_port.py listen, Claim.hold_own_address, share_port;       *)
(* librephotos/home_network.py HomeNetwork.open, HomeNetwork.close.          *)
(* Linux refuses a bind next to a socket that listens on the same port of    *)
(* 127.0.0.1 or 0.0.0.0, unless both have SO_REUSEPORT.                      *)
(* Program 2 is another LibrePhotos of the same person (another --data-dir). *)
(* ShareClaim: the claim itself has SO_REUSEPORT. ShareHeld: the claimed     *)
(* socket gets it once the port is ours.                                     *)
EXTENDS Naturals
CONSTANTS ShareClaim, ShareHeld, MaxOpens
Programs == {1, 2}
Ports == {1, 2}
VARIABLES own, shares, all, refused, opens
vars == <<own, shares, all, refused, opens>>

TypeOK == /\ own \in [Programs -> Ports \cup {0}] /\ shares \in [Programs -> BOOLEAN]
          /\ all \in [Programs -> Ports \cup {0}] /\ refused \in BOOLEAN
          /\ opens \in 0..MaxOpens
Init == /\ own = [p \in Programs |-> 0] /\ shares = [p \in Programs |-> FALSE]
        /\ all = [p \in Programs |-> 0] /\ refused = FALSE /\ opens = 0

Free(port, sharing) ==
  \A p \in Programs : /\ own[p] = port => (sharing /\ shares[p])
                      /\ all[p] = port => sharing

(* standalone.py claims the usual port, or the next one when it is taken.    *)
Claim(p) == /\ own[p] = 0
            /\ \E port \in Ports :
                 /\ Free(port, ShareClaim)
                 /\ \A lower \in Ports : lower < port => ~Free(lower, ShareClaim)
                 /\ own' = [own EXCEPT ![p] = port]
            /\ shares' = [shares EXCEPT ![p] = ShareClaim]
            /\ UNCHANGED <<all, refused, opens>>
Hold(p) == /\ own[p] # 0 /\ ~shares[p] /\ ShareHeld
           /\ shares' = [shares EXCEPT ![p] = TRUE]
           /\ UNCHANGED <<own, all, refused, opens>>
Holds(p) == own[p] # 0 /\ (shares[p] \/ ~ShareHeld)
Open(p) == /\ Holds(p) /\ all[p] = 0 /\ opens < MaxOpens /\ opens' = opens + 1
           /\ IF Free(own[p], TRUE)
              THEN all' = [all EXCEPT ![p] = own[p]] /\ UNCHANGED refused
              ELSE refused' = TRUE /\ UNCHANGED all
           /\ UNCHANGED <<own, shares>>
Close(p) == /\ all[p] # 0 /\ all' = [all EXCEPT ![p] = 0]
            /\ UNCHANGED <<own, shares, refused, opens>>
Quit(p) == /\ own[p] # 0 /\ own' = [own EXCEPT ![p] = 0]
           /\ shares' = [shares EXCEPT ![p] = FALSE] /\ all' = [all EXCEPT ![p] = 0]
           /\ UNCHANGED <<refused, opens>>

Next == \E p \in Programs : Claim(p) \/ Hold(p) \/ Open(p) \/ Close(p) \/ Quit(p)
Spec == Init /\ [][Next]_vars

(* Two programs on one port would each get some of the connections.          *)
OneProgramPerPort == \A port \in Ports : \A p, q \in Programs :
  (p # q /\ port \in {own[p], all[p]}) => port \notin {own[q], all[q]}
OthersGetIn == ~refused
=============================================================================
