----------------------------- MODULE ServerAddress -----------------------------
(* The server's address and the tokens for it: what is stored, what the app    *)
(* holds in memory, and who sends a request to which server.                   *)
(* Code: apps/mobile/src/stores/settings.ts (setServerUrl, hydrateServerUrl),   *)
(* features/auth/LoginScreen.tsx handleSubmit, features/auth/session.ts         *)
(* startSession (storeTokens), stores/auth.ts bootstrap,                       *)
(* features/auth/useSessionBootstrap.ts, and sync/background/tasks.ts           *)
(* runBackgroundPass, which the OS may run in a process without any screen.     *)
(* Signing out removes the tokens and leaves the address (MobileLogout).        *)
EXTENDS Naturals
CONSTANTS StoreWithTokens,  \* the code: the address is stored just before its tokens
          PassHydrates,     \* the code: the background pass reads the stored address
          KeepMemory,       \* the code: a late read does not replace an address in use
          PassChecksServer, \* the code: the pass stops when the app holds another server
          RetryStart,       \* the code: a start that could not read the keychain is settled when the app is open
          MaxLogins, MaxKills
VARIABLES url, tokens, proc, mem, status, boot, login, pass, writing, logins, kills, wrong, mute
vars == <<url, tokens, proc, mem, status, boot, login, pass, writing, logins, kills, wrong, mute>>

None == "none"
Servers == {"a", "b"}
Maybe == Servers \cup {None}

TypeOK ==
  /\ url \in Maybe /\ tokens \in Maybe /\ mem \in Maybe /\ writing \in Maybe
  /\ proc \in {"off", "background", "open"}
  /\ status \in {"unknown", "in", "out"}
  /\ boot \in {"todo", "read", "failed", "done"}
  /\ login \in Maybe /\ pass \in Maybe \cup {"idle"}
  /\ logins \in 0..MaxLogins /\ kills \in 0..MaxKills
  /\ wrong \in BOOLEAN /\ mute \in BOOLEAN

Init ==
  /\ url = "a" /\ tokens \in {"a", None} /\ proc = "off" /\ mem = None
  /\ status = "unknown" /\ boot = "todo" /\ login = None /\ pass = "idle" /\ writing = None
  /\ logins = 0 /\ kills = 0 /\ wrong = FALSE /\ mute = FALSE

stored == <<url, tokens>>
counts == <<logins, kills>>
seen == <<wrong, mute>>

\* The OS starts the app without a screen; a tap opens it.
Launch ==
  /\ proc = "off" /\ proc' = "background"
  /\ UNCHANGED <<stored, mem, status, boot, login, pass, writing, counts, seen>>

Open ==
  /\ proc \in {"off", "background"} /\ proc' = "open"
  /\ UNCHANGED <<stored, mem, status, boot, login, pass, writing, counts, seen>>

Kill ==
  /\ proc # "off" /\ kills < MaxKills /\ kills' = kills + 1
  /\ proc' = "off" /\ mem' = None /\ status' = "unknown" /\ boot' = "todo"
  /\ login' = None /\ pass' = "idle" /\ writing' = None
  /\ UNCHANGED <<stored, logins, seen>>

Hydrated == IF KeepMemory /\ mem # None THEN mem ELSE IF url # None THEN url ELSE mem

\* bootstrap: the screen's start reads the address, then the tokens. While the
\* phone is locked the keychain refuses.
BootRead ==
  /\ proc # "off" /\ status = "unknown"
  /\ boot = "todo" \/ (boot = "failed" /\ RetryStart /\ proc = "open")
  /\ \/ boot' = "read" /\ mem' = Hydrated
     \/ proc = "background" /\ boot' = "failed" /\ UNCHANGED mem
  /\ UNCHANGED <<stored, proc, status, login, pass, writing, counts, seen>>

BootDone ==
  /\ boot = "read" /\ boot' = "done"
  /\ status' = IF tokens # None /\ mem # None THEN "in" ELSE "out"
  /\ UNCHANGED <<stored, proc, mem, login, pass, writing, counts, seen>>

\* The login screen: the address goes into memory, then the request is sent.
Submit(s) ==
  /\ proc = "open" /\ status = "out" /\ login = None /\ logins < MaxLogins
  /\ logins' = logins + 1 /\ login' = s /\ mem' = s
  /\ writing' = IF StoreWithTokens THEN None ELSE s
  /\ UNCHANGED <<stored, proc, status, boot, pass, kills, seen>>

\* The write nobody waits for; the keychain may also refuse it.
Written ==
  /\ writing # None /\ writing' = None /\ url' \in {writing, url}
  /\ UNCHANGED <<tokens, proc, mem, status, boot, login, pass, counts, seen>>

\* The answer comes from the server that was asked, and its tokens are stored
\* with the address the app holds by then.
Refused ==
  /\ login # None /\ login' = None
  /\ UNCHANGED <<stored, proc, mem, status, boot, pass, writing, counts, seen>>

Accepted ==
  /\ login # None /\ login' = None /\ status' = "in"
  /\ tokens' = login
  /\ url' = IF StoreWithTokens THEN mem ELSE url
  /\ UNCHANGED <<proc, mem, boot, pass, writing, counts, seen>>

SignOut ==
  /\ status = "in" /\ proc = "open" /\ tokens' = None /\ status' = "out"
  /\ UNCHANGED <<url, proc, mem, boot, login, pass, writing, counts, seen>>

\* The session check at the start failed (DatabaseGate): the login screen shows,
\* and the tokens are still stored.
CheckFails ==
  /\ status = "in" /\ proc = "open" /\ status' = "out"
  /\ UNCHANGED <<stored, proc, mem, boot, login, pass, writing, counts, seen>>

\* runBackgroundPass: nothing to do without tokens, then the stored address is
\* read, and then requests go out with the stored tokens.
PassRead ==
  /\ proc # "off" /\ pass = "idle" /\ tokens # None /\ pass' = url
  /\ UNCHANGED <<stored, proc, mem, status, boot, login, writing, counts, seen>>

PassRun ==
  /\ pass # "idle" /\ pass' = "idle"
  /\ LET now == IF ~PassHydrates \/ (KeepMemory /\ mem # None) THEN mem ELSE pass
         sends == tokens # None /\ (PassChecksServer => now = url)
     IN /\ mem' = now
        /\ mute' = (mute \/ (sends /\ now = None))
        /\ wrong' = (wrong \/ (sends /\ now # None /\ now # tokens))
  /\ UNCHANGED <<stored, proc, status, boot, login, writing, counts>>

Next == Launch \/ Open \/ Kill \/ BootRead \/ BootDone \/ (\E s \in Servers : Submit(s))
        \/ Written \/ Refused \/ Accepted \/ SignOut \/ CheckFails
        \/ PassRead \/ PassRun
Spec == Init /\ [][Next]_vars /\ WF_vars(Open) /\ WF_vars(BootRead) /\ WF_vars(BootDone)

\* Stored tokens always lie next to the address of the server that gave them.
TokensWithTheirServer == tokens # None => url = tokens
\* A pass never sends without an address: each try would count against the edit.
PassKnowsServer == ~mute
\* A pass never takes one server's tokens to another.
PassAsksOwner == ~wrong
\* An open app settles on the photos or the login screen.
StartSettles == (<>[](proc = "open")) => <>(status # "unknown")
===============================================================================
