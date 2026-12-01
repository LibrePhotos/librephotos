----------------------------- MODULE WriteBack -----------------------------
(* Two write-backs of the app on one JPEG (Save: write_metadata -> write_jpeg *)
(* or write_sidecar; Rotate: rotate_file -> set_file_orientation /            *)
(* rotate_reencode) and one external editor, on the same file.                *)
(* Code (apps/desktop/src-tauri/src):                                         *)
(*  Read    xmp/files.rs:161 std::fs::read(path)  / jpegmeta.rs:396           *)
(*  Open    jpegmeta.rs:435 std::fs::write(tmp) = File::create (truncates an  *)
(*          existing <photo>.lpview-tmp: one fixed name for every writer)     *)
(*  Write1/Write2  write_all: the bytes land in two parts                     *)
(*  Rename  jpegmeta.rs:436 std::fs::rename(tmp, path); fails if the tmp name *)
(*          is gone.  No lock, no check that the photo is still what was read.*)
(*  The two app writers run on spawn_blocking threads (lib.rs:37-43) from two *)
(*  independent JS chains: useEditable.ts chain and App.tsx rotateChain.      *)
(* An inode at the photo path that is "bad" is a corrupt photo if the app is  *)
(* killed now (or for good when it stays).                                    *)
(* Unique / Lock / Check = TRUE is the fix: a per-writer temp name, one lock  *)
(* per path for the app's writers, and rename only if the photo's inode       *)
(* (size + mtime) is still the one that was read (check + rename idealized as *)
(* one step).                                                                 *)
EXTENDS Naturals, FiniteSets
CONSTANTS Unique, Lock, Check

App == {"save", "rotate"}
W == App \cup {"ext"}
Inodes == 1..4
Names == W \cup {"shared"}
Bad == [ok |-> FALSE, e |-> {}]
Pcs == {"idle", "read", "open", "half", "written", "done"}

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

Busy(w) == pc[w] \in {"read", "open", "half", "written"}
Read(w) == /\ pc[w] = "idle"
           /\ (Lock /\ w \in App) => \A v \in App \ {w} : ~Busy(v)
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
Rename(w) == /\ pc[w] = "written"
             /\ pc' = [pc EXCEPT ![w] = "done"]
             /\ IF tmp[name(w)] # 0 /\ (Check /\ w \in App => path = readIno[w])
                THEN /\ path' = tmp[name(w)]
                     /\ tmp' = [tmp EXCEPT ![name(w)] = 0]
                     /\ clobber' = clobber \cup {<<v, w>> : v \in Lost(cont[path], cont[tmp[name(w)]])}
                ELSE UNCHANGED <<path, tmp, clobber>>
             /\ UNCHANGED <<cont, nxt, buf, h, wrote, mixed, readIno>>

Next == \E w \in W : Read(w) \/ Open(w) \/ Write1(w) \/ Write2(w) \/ Rename(w)
Spec == Init /\ [][Next]_vars

Intact == cont[path].ok
NoAppClobber == \A c \in clobber : c[2] = "ext"
=============================================================================
