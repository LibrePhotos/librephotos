import type { DateRuleOutcome, DateRulesTest, Photo } from "@librephotos/api-client/core";
import { IconCircleCheck, IconInfoCircle } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { t, useT } from "../../i18n";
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
  if (outcome.outcome === "not_applicable") return t("daterules.test_not_applicable");
  return t("daterules.test_error", { error: outcome.error ?? "" });
}

function Summary({ result }: { result: DateRulesTest }) {
  useT();
  if (result.date_set_by_user) {
    return <Alert>{t("daterules.test_set_by_hand")}</Alert>;
  }
  const winner = result.winner === null ? undefined : result.outcomes[result.winner];
  if (!winner || result.winner === null) return <p className="section-text">{t("daterules.test_no_winner")}</p>;
  const shown = result.exif_timestamp ? wallClockText(result.exif_timestamp) : null;
  const read = winner.local_time ? wallClockText(winner.local_time) : null;
  return (
    <div className="why-summary">
      <p>{t("daterules.test_winner", { name: ruleName(winner, result.winner), date: readDate(winner) })}</p>
      {shown && shown !== read && <p className="server-dim">{t("daterules.test_differs", { date: shown })}</p>}
    </div>
  );
}

type TestState = { status: "loading" } | { status: "error"; error: string } | { status: "ready"; result: DateRulesTest };

function DateRulesDialog({ file, photoId, onClose }: { file: ServerEntry; photoId: string; onClose(): void }) {
  useT();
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
      title={t("daterules.why")}
      width={560}
      onClose={onClose}
      actions={
        <Button variant="default" onClick={onClose}>
          {t("close")}
        </Button>
      }
    >
      <div data-testid="why-this-date">
        {state.status === "loading" && <Loader label={t("loading")} />}
        {state.status === "error" && (
          <Alert tone="orange">
            {t("daterules.test_failed")} {state.error}
          </Alert>
        )}
        {state.status === "ready" && (
          <>
            <Summary result={state.result} />
            <table className="why-table">
              <thead>
                <tr>
                  <th>{t("daterules.test_rule")}</th>
                  <th>{t("daterules.test_outcome")}</th>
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
                            {t("daterules.test_used")}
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
  useT();
  const [open, setOpen] = useState(false);
  const matches = useAccountMatches(file);
  if (!matches || !ownsPhoto(file, photo)) return null;
  const label = photo.date_set_by_user ? t("whyDate.setByYou", { why: t("daterules.why"), set: t("lightbox.sidebar.datesetbyuser") }) : t("daterules.why");
  return (
    <>
      <IconButton icon={IconInfoCircle} label={label} size="sm" onClick={() => setOpen(true)} tipEnd />
      {open && <DateRulesDialog file={file} photoId={photo.id} onClose={() => setOpen(false)} />}
    </>
  );
}
