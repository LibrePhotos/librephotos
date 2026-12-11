import type { DateRuleOutcome, DateRulesTest, Photo } from "@librephotos/api-client/core";
import { IconCircleCheck, IconInfoCircle } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { errorText } from "../../lib/infoCache";
import { Button, Loader } from "../../ui/Button";
import { Alert, Badge } from "../../ui/Display";
import { IconButton } from "../../ui/IconButton";
import { Modal } from "../../ui/Modal";
import { ownsPhoto, testDateRules } from "../../viewer/serverActions";
import { useAccountMatches } from "../../viewer/serverPhoto";
import type { ServerEntry } from "../../viewer/source";
import { ruleName, utcOffsetText, wallClockText } from "../../viewer/dateRules";
import "./Sections.css";

function readDate(outcome: DateRuleOutcome): string {
  if (!outcome.local_time) return "";
  const date = wallClockText(outcome.local_time);
  return outcome.utc_offset === null ? date : `${date} (${utcOffsetText(outcome.utc_offset)})`;
}

function outcomeText(outcome: DateRuleOutcome): string {
  if (outcome.outcome === "applies") return readDate(outcome);
  if (outcome.outcome === "not_applicable") return "Does not apply";
  return `Cannot run: ${outcome.error ?? ""}`;
}

function Summary({ result }: { result: DateRulesTest }) {
  if (result.date_set_by_user) {
    return <Alert>This date was set by hand, and it wins over every rule. Remove it in the info panel to hand the photo back to the rules.</Alert>;
  }
  const winner = result.winner === null ? undefined : result.outcomes[result.winner];
  if (!winner || result.winner === null) return <p className="section-text">None of your rules finds a date in this photo.</p>;
  const shown = result.exif_timestamp ? wallClockText(result.exif_timestamp) : null;
  const read = winner.local_time ? wallClockText(winner.local_time) : null;
  return (
    <div className="why-summary">
      <p>
        A scan takes the date from {ruleName(winner, result.winner)}: {readDate(winner)}
      </p>
      {shown && shown !== read && (
        <p className="server-dim">
          The photo shows {shown} now. Apply date rules to existing photos, or a rescan, would change it.
        </p>
      )}
    </div>
  );
}

type TestState = { status: "loading" } | { status: "error"; error: string } | { status: "ready"; result: DateRulesTest };

function DateRulesDialog({ file, photoId, onClose }: { file: ServerEntry; photoId: string; onClose(): void }) {
  const [state, setState] = useState<TestState>({ status: "loading" });
  useEffect(() => {
    let live = true;
    testDateRules(file, photoId).then(
      result => live && setState({ status: "ready", result }),
      (err: unknown) => live && setState({ status: "error", error: errorText(err) }),
    );
    return () => {
      live = false;
    };
  }, [file, photoId]);
  return (
    <Modal
      title="Why this date?"
      width={560}
      onClose={onClose}
      actions={
        <Button variant="default" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div onKeyDown={e => e.stopPropagation()} data-testid="why-this-date">
        {state.status === "loading" && <Loader label="Loading" />}
        {state.status === "error" && <Alert tone="orange">The rules could not be tested on this photo. {state.error}</Alert>}
        {state.status === "ready" && (
          <>
            <Summary result={state.result} />
            <table className="why-table">
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>What it reads</th>
                </tr>
              </thead>
              <tbody>
                {state.result.outcomes.map((outcome, position) => {
                  const used = !state.result.date_set_by_user && position === state.result.winner;
                  return (
                    <tr key={position} className={used ? "used" : undefined}>
                      <td>
                        {ruleName(outcome, position)}
                        {used && (
                          <Badge tone="teal" size="xs">
                            <IconCircleCheck size={12} aria-hidden="true" />
                            Used
                          </Badge>
                        )}
                      </td>
                      <td className={outcome.outcome === "applies" ? undefined : "server-dim"}>{outcomeText(outcome)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </div>
    </Modal>
  );
}

export function WhyThisDate({ file, photo }: { file: ServerEntry; photo: Photo }) {
  const [open, setOpen] = useState(false);
  const matches = useAccountMatches(file);
  if (!matches || !ownsPhoto(file, photo)) return null;
  const label = photo.date_set_by_user ? "Why this date? Set by you" : "Why this date?";
  return (
    <>
      <IconButton icon={IconInfoCircle} label={label} size="sm" onClick={() => setOpen(true)} tipEnd />
      {open && <DateRulesDialog file={file} photoId={photo.id} onClose={() => setOpen(false)} />}
    </>
  );
}
