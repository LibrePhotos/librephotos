----------------------------- MODULE ExportCopy -----------------------------
(* "Export a copy" of an edited photo                                        *)
(* (apps/desktop/src-tauri/src/editing/export.rs, export and publish)        *)
(* against another program that writes the photo or takes a name in its       *)
(* folder, and against a second export of the same photo.                    *)
(* photo: the photo's content, which its stamp (size and mtime) tells        *)
(* apart. editFor: the content the saved edit belongs to. names: what is at  *)
(* <stem>-edited.jpg, <stem>-edited-2.jpg, ... (Free when nothing is).       *)
(* Code:                                                                     *)
(*  Open      export: the stamp is taken and compared with the edit's        *)
(*  Read      rendered: the picture is read; it is written to a hidden part  *)
(*  Check     export: the stamp once more, else no copy                      *)
(*  Look      publish: symlink_metadata skips a name that is taken           *)
(*  Publish   move_to_free_name: fails when the name was taken meanwhile     *)
(* Left out: the metadata on screen, which comes with the edit, and a        *)
(* program that rewrites the photo without changing its stamp. The app makes *)
(* one copy at a time; here two can run at once, as from two windows.        *)
EXTENDS Integers, FiniteSets
CONSTANTS Exports, Names, Writes, Free, Other, FirstCheck, SecondCheck, MoveRefusesTaken

VARIABLES photo, editFor, names, others, ex
vars == <<photo, editFor, names, others, ex>>

Contents == 1..(Writes + 1)
Idle == [at |-> "new", seen |-> 0, read |-> 0, name |-> 1]

TypeOK == /\ photo \in Contents /\ editFor \in Contents
          /\ names \in [1..Names -> {Free, Other} \cup (Exports \X Contents)]
          /\ others \subseteq 1..Names
          /\ ex \in [Exports -> [at : {"new", "opened", "read", "looking", "moving", "done", "refused"},
                                 seen : 0..(Writes + 1), read : 0..(Writes + 1), name : 1..(Names + 1)]]

Init == /\ photo = 1 /\ editFor = 1
        /\ names = [n \in 1..Names |-> Free] /\ others = {}
        /\ ex = [e \in Exports |-> Idle]

Rewrite == photo <= Writes /\ photo' = photo + 1 /\ UNCHANGED <<editFor, names, others, ex>>
TakeName(n) == /\ names[n] = Free /\ others = {}
               /\ names' = [names EXCEPT ![n] = Other] /\ others' = others \cup {n}
               /\ UNCHANGED <<photo, editFor, ex>>

Open(e) == /\ ex[e].at = "new"
           /\ ex' = [ex EXCEPT ![e].at = IF FirstCheck /\ photo # editFor THEN "refused" ELSE "opened",
                               ![e].seen = photo]
           /\ UNCHANGED <<photo, editFor, names, others>>
Read(e) == /\ ex[e].at = "opened"
           /\ ex' = [ex EXCEPT ![e].at = "read", ![e].read = photo]
           /\ UNCHANGED <<photo, editFor, names, others>>
Check(e) == /\ ex[e].at = "read"
            /\ ex' = [ex EXCEPT ![e].at = IF SecondCheck /\ photo # ex[e].seen THEN "refused" ELSE "looking"]
            /\ UNCHANGED <<photo, editFor, names, others>>
Look(e) == /\ ex[e].at = "looking"
           /\ ex' = IF ex[e].name > Names THEN [ex EXCEPT ![e].at = "refused"]
                    ELSE IF names[ex[e].name] = Free THEN [ex EXCEPT ![e].at = "moving"]
                    ELSE [ex EXCEPT ![e].name = @ + 1]
           /\ UNCHANGED <<photo, editFor, names, others>>
Publish(e) == /\ ex[e].at = "moving"
              /\ IF MoveRefusesTaken /\ names[ex[e].name] # Free
                 THEN ex' = [ex EXCEPT ![e].at = "looking", ![e].name = @ + 1] /\ UNCHANGED names
                 ELSE /\ ex' = [ex EXCEPT ![e].at = "done"]
                      /\ names' = [names EXCEPT ![ex[e].name] = <<e, ex[e].read>>]
              /\ UNCHANGED <<photo, editFor, others>>

Step(e) == Open(e) \/ Read(e) \/ Check(e) \/ Look(e) \/ Publish(e)
Next == Rewrite \/ (\E n \in 1..Names : TakeName(n)) \/ (\E e \in Exports : Step(e))
Spec == Init /\ [][Next]_vars /\ \A e \in Exports : WF_vars(Step(e))

NothingOverwritten == /\ \A n \in others : names[n] = Other
                      /\ \A e \in Exports : ex[e].at = "done" => names[ex[e].name][1] = e
OfTheEditedPhoto == \A e \in Exports : ex[e].at = "done" => ex[e].read = editFor
Ends == \A e \in Exports : <>(ex[e].at \in {"done", "refused"})
=============================================================================
