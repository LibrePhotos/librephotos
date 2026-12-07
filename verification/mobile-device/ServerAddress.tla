----------------------------- MODULE ServerAddress -----------------------------
(* The server's address and the tokens for it: what is stored, what the app    *)
(* holds in memory, and who sends a request to which server.                   *)
(* Code: apps/mobile/src/stores/settings.ts (setServerUrl, hydrateServerUrl),   *)
(* features/auth/LoginScreen.tsx handleSubmit with lib/apiClient.ts             *)
(* signInClient, features/auth/session.ts startSession with lib/tokenStorage.ts *)
(* setTokens, stores/auth.ts bootstrap, features/auth/useSessionBootstrap.ts,   *)
(* packages/api-client/src/transport/client.ts authHeader, and                  *)
(* sync/background/tasks.ts runBackgroundPass, which the OS may run in a        *)
(* process without any screen. Every keychain write is its own step: the app    *)
(* can be killed, or the keychain can refuse, between any two of them.          *)
(* Signing out removes the tokens and leaves the address (MobileLogout).        *)
EXTENDS Naturals
CONSTANTS BareLogin,        \* the code: a login takes no stored token along
          MoveOnAccept,     \* the code: the app moves to the typed address when its server accepts
          StoreWithTokens,  \* the code: the address is stored just before its tokens
          ForgetFirst,      \* the code: the old tokens are deleted before the address changes
          PassHydrates,     \* the code: the background pass reads the stored address
          KeepMemory,       \* the code: a late read does not replace an address in use
          PassChecksServer, \* the code: the pass stops when the app holds another server
          RetryStart,       \* the code: a start that could not read the keychain is settled when the app is open
          MaxLogins, MaxKills
VARIABLES url, tokens, proc, mem, status, boot, login, sign, pass, writing, logins, kills, wrong, mute
vars == <<url, tokens, proc, mem, status, boot, login, sign, pass, writing, logins, kills, wrong, mute>>

None == "none"
Servers == {"a", "b"}
Maybe == Servers \cup {None}

TypeOK ==
  /\ url \in Maybe /\ tokens \in Maybe /\ mem \in Maybe /\ writing \in Maybe
  /\ proc \in {"off", "background", "open"}
  /\ status \in {"unknown", "in", "out"}
  /\ boot \in {"todo", "read", "failed", "done"}
  /\ login \in Maybe /\ sign \in {"none", "asked", "forgotten", "moved"}
  /\ (login = None) = (sign = "none") /\ pass \in Maybe \cup {"idle"}
  /\ logins \in 0..MaxLogins /\ kills \in 0..MaxKills
  /\ wrong \in BOOLEAN /\ mute \in BOOLEAN

Init ==
  /\ url \in {"a", None} /\ tokens \in {"a", None} /\ (tokens # None => url = tokens)
  /\ proc = "off" /\ mem = None
  /\ status = "unknown" /\ boot = "todo" /\ login = None /\ sign = "none" /\ pass = "idle" /\ writing = None
  /\ logins = 0 /\ kills = 0 /\ wrong = FALSE /\ mute = FALSE

stored == <<url, tokens>>
counts == <<logins, kills>>
seen == <<wrong, mute>>

\* The OS starts the app without a screen; a tap opens it.
Launch ==
  /\ proc = "off" /\ proc' = "background"
  /\ UNCHANGED <<stored, mem, status, boot, login, sign, pass, writing, counts, seen>>

Open ==
  /\ proc \in {"off", "background"} /\ proc' = "open"
  /\ UNCHANGED <<stored, mem, status, boot, login, sign, pass, writing, counts, seen>>

Kill ==
  /\ proc # "off" /\ kills < MaxKills /\ kills' = kills + 1
  /\ proc' = "off" /\ mem' = None /\ status' = "unknown" /\ boot' = "todo"
  /\ login' = None /\ sign' = "none" /\ pass' = "idle" /\ writing' = None
  /\ UNCHANGED <<stored, logins, seen>>

Hydrated == IF KeepMemory /\ mem # None THEN mem ELSE IF url # None THEN url ELSE mem

\* bootstrap: the screen's start reads the address, then the tokens. While the
\* phone is locked the keychain refuses.
BootRead ==
  /\ proc # "off" /\ status = "unknown"
  /\ boot = "todo" \/ (boot = "failed" /\ RetryStart /\ proc = "open")
  /\ \/ boot' = "read" /\ mem' = Hydrated
     \/ proc = "background" /\ boot' = "failed" /\ UNCHANGED mem
  /\ UNCHANGED <<stored, proc, status, login, sign, pass, writing, counts, seen>>

BootDone ==
  /\ boot = "read" /\ boot' = "done"
  /\ status' = IF tokens # None /\ mem # None THEN "in" ELSE "out"
  /\ UNCHANGED <<stored, proc, mem, login, sign, pass, writing, counts, seen>>

\* The login screen sends the credentials to the typed address. The form starts
\* with the address the app holds (mem) and writes nothing until it is sent, and
\* its show-password switch stores nothing, so any s can still be typed.
Submit(s) ==
  /\ proc = "open" /\ status = "out" /\ sign = "none" /\ logins < MaxLogins
  /\ logins' = logins + 1 /\ login' = s /\ sign' = "asked"
  /\ mem' = IF MoveOnAccept THEN mem ELSE s
  /\ writing' = IF StoreWithTokens THEN None ELSE s
  /\ wrong' = (wrong \/ (~BareLogin /\ tokens # None /\ tokens # s))
  /\ UNCHANGED <<stored, proc, status, boot, pass, kills, mute>>

\* The write nobody waits for; the keychain may also refuse it.
Written ==
  /\ writing # None /\ writing' = None /\ url' \in {writing, url}
  /\ UNCHANGED <<tokens, proc, mem, status, boot, login, sign, pass, counts, seen>>

\* The server refuses, or the keychain refuses one of the writes below.
Refused ==
  /\ sign # "none" /\ sign' = "none" /\ login' = None
  /\ UNCHANGED <<stored, proc, mem, status, boot, pass, writing, counts, seen>>

\* The server accepts. setTokens deletes the old tokens, stores the address with
\* startSession's moveToServer, which also moves the app there, and stores the
\* new tokens.
Forget ==
  /\ sign = "asked" /\ sign' = "forgotten"
  /\ tokens' = IF ForgetFirst THEN None ELSE tokens
  /\ UNCHANGED <<url, proc, mem, status, boot, login, pass, writing, counts, seen>>

Move ==
  /\ sign = "forgotten" /\ sign' = "moved"
  /\ url' = IF StoreWithTokens THEN login ELSE url
  /\ mem' = IF MoveOnAccept THEN login ELSE mem
  /\ UNCHANGED <<tokens, proc, status, boot, login, pass, writing, counts, seen>>

Accepted ==
  /\ sign = "moved" /\ sign' = "none" /\ login' = None
  /\ tokens' = login /\ status' = "in"
  /\ UNCHANGED <<url, proc, mem, boot, pass, writing, counts, seen>>

SignOut ==
  /\ status = "in" /\ proc = "open" /\ tokens' = None /\ status' = "out"
  /\ UNCHANGED <<url, proc, mem, boot, login, sign, pass, writing, counts, seen>>

\* The session check at the start failed (DatabaseGate): the login screen shows,
\* and the tokens are still stored.
CheckFails ==
  /\ status = "in" /\ proc = "open" /\ status' = "out"
  /\ UNCHANGED <<stored, proc, mem, boot, login, sign, pass, writing, counts, seen>>

\* runBackgroundPass: nothing to do without tokens, then the stored address is
\* read, and then requests go out with the stored tokens.
PassRead ==
  /\ proc # "off" /\ pass = "idle" /\ tokens # None /\ pass' = url
  /\ UNCHANGED <<stored, proc, mem, status, boot, login, sign, writing, counts, seen>>

PassRun ==
  /\ pass # "idle" /\ pass' = "idle"
  /\ LET now == IF ~PassHydrates \/ (KeepMemory /\ mem # None) THEN mem ELSE pass
         sends == tokens # None /\ (PassChecksServer => now = url)
     IN /\ mem' = now
        /\ mute' = (mute \/ (sends /\ now = None))
        /\ wrong' = (wrong \/ (sends /\ now # None /\ now # tokens))
  /\ UNCHANGED <<stored, proc, status, boot, login, sign, writing, counts>>

Next == Launch \/ Open \/ Kill \/ BootRead \/ BootDone \/ (\E s \in Servers : Submit(s))
        \/ Written \/ Refused \/ Forget \/ Move \/ Accepted \/ SignOut \/ CheckFails
        \/ PassRead \/ PassRun
Spec == Init /\ [][Next]_vars /\ WF_vars(Open) /\ WF_vars(BootRead) /\ WF_vars(BootDone)

\* Stored tokens always lie next to the address of the server that gave them.
TokensWithTheirServer == tokens # None => url = tokens
\* A pass never sends without an address: each try would count against the edit.
PassKnowsServer == ~mute
\* No login and no pass takes one server's tokens to another.
TokensStayHome == ~wrong
\* Any other request the app sends, at any moment, also goes to their server:
\* it takes the stored tokens to the address in memory.
AppAsksOwner == tokens # None /\ mem # None => mem = tokens
\* An open app settles on the photos or the login screen.
StartSettles == (<>[](proc = "open")) => <>(status # "unknown")
===============================================================================
