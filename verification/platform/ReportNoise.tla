----------------------------- MODULE ReportNoise -----------------------------
(***************************************************************************)
(* Which failures become error reports, and what the user is left with,   *)
(* when the environment fails rather than LibrePhotos.                     *)
(*                                                                         *)
(* DbDown       the database host does not resolve or refuses (a restart   *)
(*              of the db container): a request or a worker's lease        *)
(*              renewal fails while Django opens the connection            *)
(*              (get_new_connection), and the error is logged.             *)
(* QueryFails   a query fails on an open connection: OperationalError too, *)
(*              but raised by the query (a missing table, a timeout).      *)
(* Attempt      one try of a model file (ml_models._fetch): the server     *)
(*              answers, or the connection fails and the next try resumes. *)
(* Exhausted    the last try failed: _try_download records the failure for *)
(*              the job's message and logs it.                             *)
(* HttpError    the model server answers with an error page: not retried.  *)
(* SsoLogin     the sign-in provider does not answer while the login view  *)
(*              reads its configuration (api/views/sso.py _oidc_view).     *)
(* ShutdownCut  uvicorn stops while a response still streams to a viewer   *)
(*              that stopped reading (a paused video): after               *)
(*              --timeout-graceful-shutdown it logs "Cancel N running      *)
(*              task(s)" and the CancelledError of the request.            *)
(* ServerError  any other error uvicorn.error logs for a request.          *)
(* Report       api/error_reports/capture.py _drop_noise decides on an     *)
(*              ERROR record.                                              *)
(*                                                                         *)
(* FilterConnect: _drop_noise drops an OperationalError raised while      *)
(* connecting. FilterAllOperational: it drops every OperationalError.     *)
(* ExhaustedAsWarning: a failure of the network after the last attempt is *)
(* a warning, not an error. SsoRedirect: the login view sends the browser *)
(* to the login page with sso_error=provider_unreachable, else it is a     *)
(* server error. FilterShutdown: _drop_noise drops uvicorn.error's         *)
(* graceful-shutdown cancellation. FilterServerLogger: it drops every      *)
(* uvicorn.error record.                                                   *)
(***************************************************************************)
EXTENDS Integers, FiniteSets

CONSTANTS Attempts, FilterConnect, FilterAllOperational, ExhaustedAsWarning, SsoRedirect,
          FilterShutdown, FilterServerLogger

Kinds == {"dbConnect", "dbQuery", "network", "httpError", "ssoUnreachable",
          "shutdownCut", "serverError"}
Environment == {"dbConnect", "network", "ssoUnreachable", "shutdownCut"}

VARIABLES logged, reports, tries, download, jobMessage, page, happened

vars == <<logged, reports, tries, download, jobMessage, page, happened>>

Init ==
  /\ logged = {} /\ reports = {} /\ tries = 0 /\ download = "running"
  /\ jobMessage = FALSE /\ page = "none" /\ happened = {}

LogError(kind) ==
  /\ logged' = logged \cup {kind}
  /\ happened' = happened \cup {kind}

DbDown ==
  /\ "dbConnect" \notin happened
  /\ LogError("dbConnect")
  /\ UNCHANGED <<reports, tries, download, jobMessage, page>>

QueryFails ==
  /\ "dbQuery" \notin happened
  /\ LogError("dbQuery")
  /\ UNCHANGED <<reports, tries, download, jobMessage, page>>

Attempt ==
  /\ download = "running" /\ tries < Attempts
  /\ tries' = tries + 1
  /\ \/ download' = "done"
     \/ download' = IF tries + 1 = Attempts THEN "exhausted" ELSE "running"
  /\ UNCHANGED <<logged, reports, jobMessage, page, happened>>

Exhausted ==
  /\ download = "exhausted"
  /\ download' = "failed" /\ jobMessage' = TRUE
  /\ happened' = happened \cup {"network"}
  /\ logged' = IF ExhaustedAsWarning THEN logged ELSE logged \cup {"network"}
  /\ UNCHANGED <<reports, tries, page>>

HttpError ==
  /\ download = "running"
  /\ download' = "failed" /\ jobMessage' = TRUE
  /\ LogError("httpError")
  /\ UNCHANGED <<reports, tries, page>>

SsoLogin ==
  /\ page = "none"
  /\ happened' = happened \cup {"ssoUnreachable"}
  /\ IF SsoRedirect
       THEN page' = "loginMessage" /\ UNCHANGED logged
       ELSE page' = "serverError" /\ logged' = logged \cup {"ssoUnreachable"}
  /\ UNCHANGED <<reports, tries, download, jobMessage>>

ShutdownCut ==
  /\ "shutdownCut" \notin happened
  /\ LogError("shutdownCut")
  /\ UNCHANGED <<reports, tries, download, jobMessage, page>>

ServerError ==
  /\ "serverError" \notin happened
  /\ LogError("serverError")
  /\ UNCHANGED <<reports, tries, download, jobMessage, page>>

Dropped(kind) ==
  \/ kind = "dbConnect" /\ (FilterConnect \/ FilterAllOperational)
  \/ kind = "dbQuery" /\ FilterAllOperational
  \/ kind = "shutdownCut" /\ (FilterShutdown \/ FilterServerLogger)
  \/ kind = "serverError" /\ FilterServerLogger

Report ==
  /\ \E kind \in logged :
       /\ logged' = logged \ {kind}
       /\ reports' = IF Dropped(kind) THEN reports ELSE reports \cup {kind}
  /\ UNCHANGED <<tries, download, jobMessage, page, happened>>

Next == DbDown \/ QueryFails \/ Attempt \/ Exhausted \/ HttpError \/ SsoLogin
        \/ ShutdownCut \/ ServerError \/ Report

Spec == Init /\ [][Next]_vars /\ WF_vars(Report) /\ WF_vars(Exhausted)

TypeOK ==
  /\ logged \subseteq Kinds /\ reports \subseteq Kinds /\ happened \subseteq Kinds
  /\ tries \in 0..Attempts
  /\ download \in {"running", "done", "exhausted", "failed"}
  /\ jobMessage \in BOOLEAN /\ page \in {"none", "loginMessage", "serverError"}

\* A failure of the environment never becomes an error report.
NoEnvironmentReport == reports \cap Environment = {}

\* The user sees why: a model that could not be fetched fails its job with a message, an unreachable
\* sign-in provider sends them back to the login page with one.
SaysWhy ==
  /\ download = "failed" => jobMessage
  /\ "ssoUnreachable" \in happened => page = "loginMessage"

\* An error of LibrePhotos' own still becomes a report.
CodeErrorsReported ==
  \A kind \in {"dbQuery", "httpError", "serverError"} : kind \in happened ~> kind \in reports
=============================================================================
