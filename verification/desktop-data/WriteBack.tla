----------------------------- MODULE WriteBack -----------------------------
(* Two write-backs of the app on one file (Save: write_metadata -> write_jpeg *)
(* or write_sidecar; Rotate: rotate_file -> set_file_orientation /            *)
(* rotate_reencode) and one external editor, on the same file.                *)
(* Code (apps/desktop/src-tauri/src):                                         *)
(*  Read    filelock::stamp, then the bytes (xmp/files.rs write_jpeg,         *)
(*          write_sidecar; jpegmeta.rs set_file_orientation; ops.rs           *)
(*          rotate_reencode); with Lock under filelock::lock_all of every     *)
(*          file written, held from the read to the rename                    *)
(*  With Apart the save and the rotation run in two instances of the app;    *)
(*  the lock reaches the other instance only with ProcessLock (an OS lock on *)
(*  a file in the app's data folder, keyed by the file's canonical folder   *)
(*  and name).                                                               *)
(*  Open    filelock::replace_file creates the temp file: with Unique         *)
(*          <file>.<pid>-<n>.lpview-tmp, else the old shared <file>.lpview-tmp*)
(*          (File::create truncates it)                                       *)
(*  Write1/Write2  write_all: the bytes land in two parts, then sync_all      *)
(*  Verify  with Check: the file still has the stamp that was read, else the  *)
(*          write gives up (CHANGED_MEANWHILE) and removes its temp file      *)
(*  Rename  std::fs::rename(tmp, path); fails if the temp name is gone.       *)
(* With Split the app's Verify and Rename are two steps, as in the code (two  *)
(* system calls); without it they are one step, an idealisation.  The         *)
(* external editor renames without any check.                                 *)
(* An inode at the photo path that is "bad" is a corrupt photo if the app is  *)
(* killed now (or for good when it stays).                                    *)
EXTENDS Naturals, FiniteSets
CONSTANTS Unique, Lock, Check, Split, Apart, ProcessLock

App == {"save", "rotate"}
W == App \cup {"ext"}
Inodes == 1..4
Names == W \cup {"shared"}
Bad == [ok |-> FALSE, e |-> {}]
Pcs == {"idle", "read", "open", "half", "written", "verified", "done"}

VARIABLES path, cont, tmp, nxt, pc, buf, h, wrote, mixed, readIno, clobber
vars == <<path, cont, tmp, nxt, pc, buf, h, wrote, mixed, readIno, clobber>>

name(w) == IF Unique \/ w = "ext" THEN w ELSE "shared"

TypeOK == /\ path \in Inodes /\ nxt \in 1..5
          /\ pc \in [W -> Pcs] /\ h \in [W -> 0..4] /\ readIno \in [W -> 0..4]
          /\ mixed \in [W -> BOOLEAN] /\ wrote \in [Inodes -> SUBSET W]
          /\ tmp \in [Names -> 0..4]

Init == /\ path = 1 /\ cont = [i \in Inodes |-> IF i = 1 THEN [ok |-> TRUE, e |-> {}] ELSE Bad]
        /\ tmp = [n \in Names |-> 0] /\ nxt = 2
        /\ pc = [w \in W |-> "idle"] /\ buf = [w \in W |-> Bad] /\ h = [w \in W |-> 0]
        /\ wrote = [i \in Inodes |-> {}] /\ mixed = [w \in W |-> FALSE]
        /\ readIno = [w \in W |-> 0] /\ clobber = {}

Busy(w) == pc[w] \in {"read", "open", "half", "written", "verified"}
Read(w) == /\ pc[w] = "idle"
           /\ (Lock /\ w \in App /\ (ProcessLock \/ ~Apart)) => \A v \in App \ {w} : ~Busy(v)
           /\ buf' = [buf EXCEPT ![w] = IF ~cont[path].ok THEN Bad ELSE [ok |-> TRUE, e |-> cont[path].e \cup {w}]]
           /\ readIno' = [readIno EXCEPT ![w] = path]
           /\ pc' = [pc EXCEPT ![w] = "read"]
           /\ UNCHANGED <<path, cont, tmp, nxt, h, wrote, mixed, clobber>>
Open(w) == /\ pc[w] = "read"
           /\ IF tmp[name(w)] # 0
              THEN LET i == tmp[name(w)] IN
                   /\ cont' = [cont EXCEPT ![i] = Bad]
                   /\ wrote' = [wrote EXCEPT ![i] = {}]
                   /\ mixed' = [v \in W |-> mixed[v] \/ (h[v] = i /\ pc[v] = "half")]
                   /\ h' = [h EXCEPT ![w] = i]
                   /\ UNCHANGED <<tmp, nxt>>
              ELSE /\ nxt <= 4
                   /\ cont' = [cont EXCEPT ![nxt] = Bad]
                   /\ tmp' = [tmp EXCEPT ![name(w)] = nxt]
                   /\ h' = [h EXCEPT ![w] = nxt]
                   /\ nxt' = nxt + 1
                   /\ UNCHANGED <<wrote, mixed>>
           /\ pc' = [pc EXCEPT ![w] = "open"]
           /\ UNCHANGED <<path, buf, readIno, clobber>>
Write1(w) == /\ pc[w] = "open"
             /\ cont' = [cont EXCEPT ![h[w]] = Bad]
             /\ wrote' = [wrote EXCEPT ![h[w]] = @ \cup {w}]
             /\ pc' = [pc EXCEPT ![w] = "half"]
             /\ UNCHANGED <<path, tmp, nxt, buf, h, mixed, readIno, clobber>>
Write2(w) == /\ pc[w] = "half"
             /\ cont' = [cont EXCEPT ![h[w]] = IF mixed[w] \/ wrote[h[w]] # {w} THEN Bad ELSE buf[w]]
             /\ pc' = [pc EXCEPT ![w] = "written"]
             /\ UNCHANGED <<path, tmp, nxt, buf, h, wrote, mixed, readIno, clobber>>
Lost(old, new) == IF ~old.ok \/ ~new.ok THEN {} ELSE old.e \ new.e
SplitApp(w) == Split /\ w \in App
DoRename(w) == IF tmp[name(w)] # 0
               THEN /\ path' = tmp[name(w)]
                    /\ tmp' = [tmp EXCEPT ![name(w)] = 0]
                    /\ clobber' = clobber \cup {<<v, w>> : v \in Lost(cont[path], cont[tmp[name(w)]])}
               ELSE UNCHANGED <<path, tmp, clobber>>
Verify(w) == /\ SplitApp(w) /\ pc[w] = "written"
             /\ IF ~Check \/ path = readIno[w]
                THEN pc' = [pc EXCEPT ![w] = "verified"] /\ UNCHANGED tmp
                ELSE pc' = [pc EXCEPT ![w] = "done"] /\ tmp' = [tmp EXCEPT ![name(w)] = 0]
             /\ UNCHANGED <<path, cont, nxt, buf, h, wrote, mixed, readIno, clobber>>
Rename(w) == /\ pc' = [pc EXCEPT ![w] = "done"]
             /\ IF SplitApp(w)
                THEN pc[w] = "verified" /\ DoRename(w)
                ELSE /\ pc[w] = "written"
                     /\ IF Check /\ w \in App /\ path # readIno[w]
                        THEN UNCHANGED <<path, tmp, clobber>>
                        ELSE DoRename(w)
             /\ UNCHANGED <<cont, nxt, buf, h, wrote, mixed, readIno>>

Next == \E w \in W : Read(w) \/ Open(w) \/ Write1(w) \/ Write2(w) \/ Verify(w) \/ Rename(w)
Spec == Init /\ [][Next]_vars

Intact == cont[path].ok
AppEditsKept == \A c \in clobber : ~(c[1] \in App /\ c[2] \in App)
ExternalEditsKept == \A c \in clobber : ~(c[1] = "ext" /\ c[2] \in App)
NoAppClobber == AppEditsKept /\ ExternalEditsKept
=============================================================================
