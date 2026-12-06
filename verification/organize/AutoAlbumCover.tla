---- MODULE AutoAlbumCover ----
\* Promise (models/album_auto.py:240-242): "The cover the owner picked
\* (#429) ... Event generation only adds photos to an event, so a
\* regeneration keeps it." Stated as: once nothing runs, the event's cover is
\* the owner's last pick, and its title is the one the last title run made.
\*
\* regenerate_event_titles (albums/auto_albums.py:66-91):
\*  Load   aus = AlbumAuto.objects.filter(owner=user): every event, read once
\*         at the start of the job
\*  Save1  au._generate_title(): computes the title, then self.save()
\*         (album_auto.py:274): a full save of the row loaded at Load
\*  Save2  au.save() (auto_albums.py:79): the same full save again
\* generate_event_albums has the same shape: _event_album loads the album,
\* _update_event_album calls _generate_title (full save) and album.save().
\* PATCH /api/albums/auto/{id}/ (views/album_auto.py:33-45,
\* PartialUpdateModelMixin -> ModelSerializer.update -> instance.save()):
\*  ULoad  get_object()
\*  USave  a full save: cover_photo = the pick, every other column as loaded.
\*
\* Fixed = TRUE: the fix, as the code has it now (regenerate_event_titles
\* no longer saves twice; _merge_album moves the favourite and the cover
\* with conditional UPDATEs, not modelled). The job saves update_fields=["title",
\* "title_parts", "last_modified"] (and the event run's own columns) in both
\* places; the PATCH saves update_fields=["cover_photo", "last_modified"].
\* HalfFixed = TRUE (mutation of the fix): only au.save() is narrowed,
\* _generate_title's own self.save() stays a full save.
EXTENDS Naturals

CONSTANTS Fixed, HalfFixed, Picks

Covers == 0..Picks

VARIABLES cover, title, jpc, jcover, jtitle, upc, ucover, utitle, picked, picks

vars == <<cover, title, jpc, jcover, jtitle, upc, ucover, utitle, picked, picks>>

TypeOK ==
  /\ cover \in Covers /\ title \in {"old", "new"}
  /\ jpc \in {"load", "save1", "save2", "done"}
  /\ jcover \in Covers /\ jtitle \in {"old", "new"}
  /\ upc \in {"idle", "saving"}
  /\ ucover \in Covers /\ utitle \in {"old", "new"}
  /\ picked \in Covers /\ picks \in 0..Picks

Init ==
  /\ cover = 0 /\ title = "old"
  /\ jpc = "load" /\ jcover = 0 /\ jtitle = "old"
  /\ upc = "idle" /\ ucover = 0 /\ utitle = "old"
  /\ picked = 0 /\ picks = 0

Load ==
  /\ jpc = "load"
  /\ jcover' = cover /\ jtitle' = title
  /\ jpc' = "save1"
  /\ UNCHANGED <<cover, title, upc, ucover, utitle, picked, picks>>

JobSave(full) ==
  /\ title' = "new"
  /\ cover' = IF full THEN jcover ELSE cover

Save1 ==
  /\ jpc = "save1"
  /\ JobSave(~Fixed \/ HalfFixed)
  /\ jpc' = "save2"
  /\ UNCHANGED <<jcover, jtitle, upc, ucover, utitle, picked, picks>>

Save2 ==
  /\ jpc = "save2"
  /\ JobSave(~Fixed)
  /\ jpc' = "done"
  /\ UNCHANGED <<jcover, jtitle, upc, ucover, utitle, picked, picks>>

ULoad ==
  /\ upc = "idle" /\ picks < Picks
  /\ utitle' = title
  /\ upc' = "saving"
  /\ UNCHANGED <<cover, title, jpc, jcover, jtitle, ucover, picked, picks>>

USave ==
  /\ upc = "saving"
  /\ cover' = picks + 1
  /\ picked' = picks + 1
  /\ picks' = picks + 1
  /\ title' = IF Fixed THEN title ELSE utitle
  /\ upc' = "idle"
  /\ UNCHANGED <<jpc, jcover, jtitle, ucover, utitle>>

Next == Load \/ Save1 \/ Save2 \/ ULoad \/ USave

Spec == Init /\ [][Next]_vars

Quiet == jpc = "done" /\ upc = "idle"

PickKept == Quiet => cover = picked
TitleKept == Quiet => title = "new"
====
