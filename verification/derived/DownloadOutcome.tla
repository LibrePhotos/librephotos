-------------------------- MODULE DownloadOutcome --------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS NumFiles, MaxMoves, ReportMissing, FailEmpty, CountsWithStatus, ReasonWithStatus,
  ReadsAnswer, FallsBack

Files == 1..NumFiles
NoCounts == <<0, 0>>

VARIABLES here, moves, pc, next, archive, missing, status, counts, saved, told, shown

vars == <<here, moves, pc, next, archive, missing, status, counts, saved, told, shown>>

TypeOK ==
  /\ here \subseteq Files /\ moves \in 0..MaxMoves
  /\ pc \in {"asked", "fetching", "packing", "packed", "counting", "reason", "over"}
  /\ next \in 1..(NumFiles + 1)
  /\ archive \subseteq Files /\ missing \subseteq Files
  /\ status \in {"pending", "success", "failure", "notfound"}
  /\ saved \subseteq Files
  /\ told \in {"", "complete", "partial", "notfound", "failed"}

Init ==
  /\ here \in SUBSET Files /\ moves = 0
  /\ pc = "asked" /\ next = 1
  /\ archive = {} /\ missing = {}
  /\ status = "pending" /\ counts = NoCounts
  /\ saved = {} /\ told = "" /\ shown = NoCounts

Move ==
  /\ moves < MaxMoves /\ moves' = moves + 1
  /\ here' \in SUBSET Files /\ here' # here
  /\ UNCHANGED <<pc, next, archive, missing, status, counts, saved, told, shown>>

Ask ==
  /\ pc = "asked"
  /\ pc' = IF here = Files /\ NumFiles = 1 THEN "fetching" ELSE "packing"
  /\ UNCHANGED <<here, moves, next, archive, missing, status, counts, saved, told, shown>>

FetchFile ==
  /\ pc = "fetching"
  /\ \E served \in {here = Files, FALSE} :
       IF served \/ ~ReadsAnswer
         THEN /\ pc' = "over" /\ told' = "complete"
              /\ saved' = IF served THEN here ELSE {}
         ELSE IF FallsBack
           THEN pc' = "packing" /\ UNCHANGED <<saved, told>>
           ELSE /\ pc' = "over" /\ UNCHANGED saved
                /\ told' = IF here = Files THEN "failed" ELSE "notfound"
  /\ UNCHANGED <<here, moves, next, archive, missing, status, counts, shown>>

Pack ==
  /\ pc = "packing" /\ next \in Files
  /\ next' = next + 1
  /\ IF next \in here
       THEN archive' = archive \cup {next} /\ UNCHANGED missing
       ELSE missing' = missing \cup {next} /\ UNCHANGED archive
  /\ UNCHANGED <<here, moves, pc, status, counts, saved, told, shown>>

BreakOff ==
  /\ pc = "packing" /\ next \in Files /\ next \in here
  /\ moves < MaxMoves /\ moves' = moves + 1
  /\ here' = here \ {next}
  /\ pc' = "over" /\ status' = "failure" /\ archive' = {}
  /\ UNCHANGED <<next, missing, counts, saved, told, shown>>

Packed ==
  /\ pc = "packing" /\ next = NumFiles + 1 /\ pc' = "packed"
  /\ UNCHANGED <<here, moves, next, archive, missing, status, counts, saved, told, shown>>

Result == IF ReportMissing THEN <<Cardinality(archive), Cardinality(archive \cup missing)>> ELSE NoCounts

Finish ==
  /\ pc = "packed"
  /\ IF archive = {} /\ FailEmpty
       THEN /\ UNCHANGED counts
            /\ IF ReasonWithStatus
                 THEN status' = "notfound" /\ pc' = "over"
                 ELSE status' = "failure" /\ pc' = "reason"
       ELSE /\ status' = "success"
            /\ IF CountsWithStatus
                 THEN counts' = Result /\ pc' = "over"
                 ELSE UNCHANGED counts /\ pc' = "counting"
  /\ UNCHANGED <<here, moves, next, archive, missing, saved, told, shown>>

StoreCounts ==
  /\ pc = "counting" /\ counts' = Result /\ pc' = "over"
  /\ UNCHANGED <<here, moves, next, archive, missing, status, saved, told, shown>>

StoreReason ==
  /\ pc = "reason" /\ status' = "notfound" /\ pc' = "over"
  /\ UNCHANGED <<here, moves, next, archive, missing, counts, saved, told, shown>>

Poll ==
  /\ told = "" /\ status # "pending"
  /\ IF status = "success"
       THEN /\ saved' = archive /\ shown' = counts
            /\ told' = IF counts[1] < counts[2] THEN "partial" ELSE "complete"
       ELSE /\ told' = IF status = "notfound" THEN "notfound" ELSE "failed"
            /\ UNCHANGED <<saved, shown>>
  /\ UNCHANGED <<here, moves, pc, next, archive, missing, status, counts>>

Work == Ask \/ FetchFile \/ Pack \/ Packed \/ Finish \/ StoreCounts \/ StoreReason \/ Poll

Next == Work \/ Move \/ BreakOff

Spec == Init /\ [][Next]_vars /\ WF_vars(Work)

CompleteMeansAll == told = "complete" => saved = Files

PartialSaysHowMany ==
  told = "partial" => saved # {} /\ shown = <<Cardinality(saved), NumFiles>>

NotFoundMeansNone ==
  told = "notfound" => saved = {} /\ (pc = "over" /\ status = "notfound" => missing = Files)

FailedMeansBrokenOff ==
  told = "failed" => status = "failure" /\ missing # Files

EventuallyTold == <>(told # "")
=============================================================================
