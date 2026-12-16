------------------------------- MODULE ImageToken -------------------------------
(***************************************************************************)
(* The access token a mobile screen puts in the Authorization header of    *)
(* its image requests (apps/mobile/src/hooks/use-access-token.ts).         *)
(*                                                                         *)
(* The token lives in expo-secure-store. Every read and write of it goes   *)
(* through one queue (oneAtATime in apps/mobile/src/lib/tokenStorage.ts), *)
(* so a step of the queue is one action here. Writers: a refresh by the   *)
(* transport (setAccessToken, setAccessTokenFor through sessionTokens and *)
(* storedTokens), a sign-in or a server move (setTokens, which can end    *)
(* with no token when the session hold was abandoned) and a logout        *)
(* (logOutTokens, clearTokens).                                            *)
(*                                                                         *)
(* The hook keeps a copy in React state. It reads the token with           *)
(* getAccessToken, which queues the read behind the writes, and puts the   *)
(* answer in its state when the read's promise resolves.                   *)
(*                                                                         *)
(* Notify: the code, every write step tells the subscribers                *)
(* (subscribeAccessToken) when it ends, and the hook queues a read then.   *)
(* Without it the hook reads again only when the auth status changes,      *)
(* which a sign-in and a logout do and a refresh does not.                 *)
(* Ordered: the code, the hook's reads resolve in the order they were      *)
(* queued, because they share the queue with the writes.                   *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS Notify, Ordered, MaxWrites

None == 0
Tokens == 1..MaxWrites
Values == Tokens \cup {None}
Read == [kind |-> "read"]
Write(v) == [kind |-> "write", value |-> v]
Ops == {Read} \cup {Write(v) : v \in Values}

VARIABLES stored, hook, queue, answers, writes

vars == <<stored, hook, queue, answers, writes>>

TypeOK ==
  /\ stored \in Values
  /\ hook \in Values
  /\ queue \in Seq(Ops)
  /\ answers \in Seq(Values)
  /\ writes \in 0..MaxWrites

Init ==
  /\ stored = 1
  /\ hook = None
  /\ queue = <<Read>>
  /\ answers = <<>>
  /\ writes = 1

StatusRead == IF Notify THEN <<>> ELSE <<Read>>

\* The transport stores the access token a refresh brought back.
Refresh ==
  /\ writes < MaxWrites /\ stored # None
  /\ queue' = Append(queue, Write(writes + 1))
  /\ writes' = writes + 1
  /\ UNCHANGED <<stored, hook, answers>>

\* setTokens after a login or a server move; None when its hold was abandoned.
\* onLoggedIn then flips the status to authenticated.
SignIn ==
  /\ writes < MaxWrites
  /\ \E v \in {writes + 1, None} :
       queue' = Append(queue, Write(v)) \o StatusRead
  /\ writes' = writes + 1
  /\ UNCHANGED <<stored, hook, answers>>

\* logOutTokens or the transport's clearTokens; the status flips to unauthenticated.
LogOut ==
  /\ writes < MaxWrites /\ stored # None
  /\ queue' = Append(queue, Write(None)) \o StatusRead
  /\ writes' = writes + 1
  /\ UNCHANGED <<stored, hook, answers>>

\* The head of the queue runs: a write stores its value and, with Notify,
\* the hook's listener queues a read behind it.
RunWrite ==
  /\ queue # <<>> /\ Head(queue).kind = "write"
  /\ stored' = Head(queue).value
  /\ queue' = IF Notify THEN Append(Tail(queue), Read) ELSE Tail(queue)
  /\ UNCHANGED <<hook, answers, writes>>

\* A read of the hook's runs: SecureStore.getItemAsync answers.
RunRead ==
  /\ queue # <<>> /\ Head(queue).kind = "read"
  /\ answers' = Append(answers, stored)
  /\ queue' = Tail(queue)
  /\ UNCHANGED <<stored, hook, writes>>

Without(s, i) == SubSeq(s, 1, i - 1) \o SubSeq(s, i + 1, Len(s))

\* The read's promise resolves and setToken stores its answer.
Deliver ==
  /\ answers # <<>>
  /\ \E i \in 1..Len(answers) :
       /\ Ordered => i = 1
       /\ hook' = answers[i]
       /\ answers' = Without(answers, i)
  /\ UNCHANGED <<stored, queue, writes>>

Next == Refresh \/ SignIn \/ LogOut \/ RunWrite \/ RunRead \/ Deliver

Spec == Init /\ [][Next]_vars

Settled == queue = <<>> /\ answers = <<>>

\* Once nothing is in flight, the screen's header carries the stored token.
HookHasStoredToken == Settled => hook = stored
=================================================================================
