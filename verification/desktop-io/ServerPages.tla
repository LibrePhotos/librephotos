---------------------------- MODULE ServerPages ----------------------------
(* The desktop Albums pages (apps/desktop/src/albums/pageLoader.ts,          *)
(* useServerPage.ts) and the viewer's later whole list (App.tsx              *)
(* openFromLibrary, viewer/source.ts withWholeList), one page key, against   *)
(* account switches and sign-out.                                            *)
(*  PageStart   useServerPage: a PageLoader for the signed-in account shows  *)
(*              the cached answer (ResultCache.get, which empties the cache  *)
(*              of another account with Forget), then joins the Flight in    *)
(*              the cache's table or starts one                              *)
(*  PageStop    the page unmounts: unwatch; a Flight nobody watches and the  *)
(*              viewer does not keep is cancelled and leaves the table       *)
(*  Answer      Flight.run settles: taken only while live (watched or kept,  *)
(*              and with AnswerCheck the same account still signed in): it   *)
(*              is cached (only under its own account with Forget), shown on *)
(*              the page that watches it, handed to the viewer that keeps it *)
(*  Switch      a new account or sign-out: LibraryView leaves the page, and  *)
(*              with Forget the onSessionChange listener runs forget(): the  *)
(*              caches empty and every Flight in the table is cancelled      *)
(*  ViewerOpen  a photo opened while the page loads: keep() on its Flight,   *)
(*              then the library unmounts; with ~KeptInTable a stopped page  *)
(*              takes its Flight out of the table even when kept             *)
(*  ViewerClose the viewer shows something else: a later whole list is       *)
(*              dropped by the openSeq check                                 *)
(* Forget / AnswerCheck / KeptInTable = FALSE are mutations.                 *)
EXTENDS Naturals, FiniteSets
CONSTANTS MaxFlights, MaxSwitch, Forget, AnswerCheck, KeptInTable

VARIABLES acct, switches, nextId, running, table, keepers, cache,
          mounted, pageFlight, pageShows, viewerAcct, viewerWaits, viewerMore, mergedUnder
vars == <<acct, switches, nextId, running, table, keepers, cache,
          mounted, pageFlight, pageShows, viewerAcct, viewerWaits, viewerMore, mergedUnder>>

Accounts == {"a", "b"}
None == "none"
Loading == "loading"
Ids == 1..MaxFlights
Flight == [id : Ids, acct : Accounts]
RunningIds == {r.id : r \in running}

TypeOK == /\ acct \in Accounts \cup {None} /\ switches \in 0..MaxSwitch
          /\ nextId \in 1..(MaxFlights + 1) /\ running \subseteq Flight
          /\ table \in 0..MaxFlights /\ keepers \subseteq Ids
          /\ cache \in Accounts \cup {None} /\ mounted \in BOOLEAN
          /\ pageFlight \in 0..MaxFlights /\ pageShows \in Accounts \cup {Loading}
          /\ viewerAcct \in Accounts \cup {None} /\ viewerWaits \in 0..MaxFlights
          /\ viewerMore \in Accounts \cup {None} /\ mergedUnder \in Accounts \cup {None}

Init == /\ acct = "a" /\ switches = 0 /\ nextId = 1 /\ running = {} /\ table = 0
        /\ keepers = {} /\ cache = None /\ mounted = FALSE /\ pageFlight = 0
        /\ pageShows = Loading /\ viewerAcct = None /\ viewerWaits = 0
        /\ viewerMore = None /\ mergedUnder = None

Cached == IF Forget /\ cache # acct THEN None ELSE cache

PageStart ==
  /\ acct # None /\ ~mounted
  /\ mounted' = TRUE
  /\ pageShows' = IF Cached # None THEN Cached ELSE Loading
  /\ cache' = Cached
  /\ IF table # 0
     THEN /\ pageFlight' = table
          /\ UNCHANGED <<nextId, running, table>>
     ELSE /\ nextId <= MaxFlights
          /\ pageFlight' = nextId /\ table' = nextId /\ nextId' = nextId + 1
          /\ running' = running \cup {[id |-> nextId, acct |-> acct]}
  /\ UNCHANGED <<acct, switches, keepers, viewerAcct, viewerWaits, viewerMore, mergedUnder>>

Stopped(f, kept) ==
  /\ running' = IF f \in kept THEN running ELSE {r \in running : r.id # f}
  /\ table' = IF table = f /\ (f \notin kept \/ ~KeptInTable) THEN 0 ELSE table

PageStop ==
  /\ mounted
  /\ mounted' = FALSE /\ pageFlight' = 0 /\ pageShows' = Loading
  /\ Stopped(pageFlight, keepers)
  /\ UNCHANGED <<acct, switches, nextId, keepers, cache, viewerAcct, viewerWaits, viewerMore, mergedUnder>>

Live(r) == /\ (mounted /\ pageFlight = r.id) \/ r.id \in keepers
           /\ ~AnswerCheck \/ r.acct = acct

Answer(r) ==
  /\ r \in running
  /\ running' = running \ {r}
  /\ table' = IF table = r.id THEN 0 ELSE table
  /\ keepers' = keepers \ {r.id}
  /\ IF Live(r)
     THEN /\ cache' = IF ~Forget \/ r.acct = acct THEN r.acct ELSE cache
          /\ pageShows' = IF mounted /\ pageFlight = r.id THEN r.acct ELSE pageShows
          /\ viewerMore' = IF viewerWaits = r.id THEN r.acct ELSE viewerMore
          /\ mergedUnder' = IF viewerWaits = r.id THEN acct ELSE mergedUnder
     ELSE UNCHANGED <<cache, pageShows, viewerMore, mergedUnder>>
  /\ UNCHANGED <<acct, switches, nextId, mounted, pageFlight, viewerAcct, viewerWaits>>

Switch ==
  /\ switches < MaxSwitch
  /\ \E next \in (Accounts \cup {None}) \ {acct} : acct' = next
  /\ switches' = switches + 1
  /\ mounted' = FALSE /\ pageFlight' = 0 /\ pageShows' = Loading
  /\ IF Forget
     THEN /\ cache' = None /\ table' = 0
          /\ running' = {r \in running : r.id # table /\ (r.id \in keepers \/ r.id # pageFlight)}
          /\ keepers' = IF table \in keepers THEN keepers \ {table} ELSE keepers
     ELSE /\ Stopped(pageFlight, keepers)
          /\ UNCHANGED <<cache, keepers>>
  /\ UNCHANGED <<nextId, viewerAcct, viewerWaits, viewerMore, mergedUnder>>

ViewerOpen ==
  /\ mounted
  /\ LET waits == IF pageShows = Loading /\ pageFlight \in RunningIds THEN pageFlight ELSE 0
         kept == IF waits # 0 THEN keepers \cup {waits} ELSE keepers
     IN /\ viewerAcct' = acct /\ viewerWaits' = waits /\ viewerMore' = None /\ mergedUnder' = None
        /\ keepers' = kept
        /\ mounted' = FALSE /\ pageFlight' = 0 /\ pageShows' = Loading
        /\ Stopped(pageFlight, kept)
  /\ UNCHANGED <<acct, switches, nextId, cache>>

ViewerClose ==
  /\ viewerAcct # None
  /\ viewerAcct' = None /\ viewerWaits' = 0 /\ viewerMore' = None /\ mergedUnder' = None
  /\ UNCHANGED <<acct, switches, nextId, running, table, keepers, cache, mounted, pageFlight, pageShows>>

Next == PageStart \/ PageStop \/ Switch \/ ViewerOpen \/ ViewerClose
        \/ \E r \in running : Answer(r)
Spec == Init /\ [][Next]_vars

ShownIsSignedIn == mounted /\ pageShows # Loading => pageShows = acct
WholeListOfViewerAccount == viewerMore # None => viewerMore = viewerAcct /\ mergedUnder = viewerAcct
=============================================================================
