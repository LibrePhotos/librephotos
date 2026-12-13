import { useMemo, useState } from "react";
import { setDatePlan, shiftPlan } from "../edits/bulkEdits";
import type { EditPlan } from "../edits/photoEdits";
import { videosBeside } from "../edits/metadataTarget";
import { TARGET_LABEL, useAppSettings, VIDEO_SIDECAR_LABEL } from "../edits/settings";
import { useT } from "../i18n";
import { Button } from "../ui/Button";
import { TextInput } from "../ui/Inputs";
import { Modal } from "../ui/Modal";
import { SegmentedControl } from "../ui/Toggles";
import type { LibraryFile } from "./api";
import {
  NO_SHIFT,
  SHIFT_UNITS,
  UNIT_MAX,
  describeDuration,
  setTakenAt,
  shiftSeconds,
  shiftTakenAt,
  wallClockIso,
  type ShiftAmount,
  type ShiftDirection,
  type ShiftUnit,
} from "./dateShift";
import "./Selection.css";

type Mode = "shift" | "set";

const UNIT_LABEL = {
  days: "changedatetime.days",
  hours: "changedatetime.hours",
  minutes: "changedatetime.minutes",
  seconds: "changedatetime.seconds",
} as const satisfies Record<ShiftUnit, string>;

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function shown(iso: string | null): string {
  if (!iso) return "—";
  const [day, time] = iso.split("T");
  return `${day ?? ""} ${time ?? ""}`;
}

export type DateChange = { plan: EditPlan; mode: Mode; count: number };

export function ChangeDateTimeModal({
  files,
  onClose,
  onApply,
}: {
  files: readonly LibraryFile[];
  onClose(): void;
  onApply(change: DateChange): void;
}) {
  const t = useT();
  const [settings] = useAppSettings();
  const dated = useMemo(() => files.filter(f => f.dated).sort((a, b) => a.takenMs - b.takenMs), [files]);
  const oldest = dated[0] ?? null;
  const newest = dated.at(-1) ?? null;
  const start = oldest ? wallClockIso(oldest.takenMs) : wallClockIso(Date.now() - new Date().getTimezoneOffset() * 60_000);
  const [mode, setMode] = useState<Mode>(dated.length > 0 ? "shift" : "set");
  const [amount, setAmount] = useState<ShiftAmount>(NO_SHIFT);
  const [day, setDay] = useState(start.slice(0, 10));
  const [time, setTime] = useState(start.slice(11, 19));
  const seconds = shiftSeconds(amount);
  const setIso = setTakenAt(day, time);
  const count = mode === "shift" ? dated.length : files.length;
  const ready = count > 0 && (mode === "shift" ? seconds !== 0 : setIso !== null);
  const reason = mode === "shift" ? t("changedatetime.entershift") : t("changedatetime.pickdatetime");
  const beside = videosBeside(files, settings.metadataTarget);
  const onlyVideos = beside === files.length;

  const apply = () => {
    if (!ready) return;
    if (mode === "shift") onApply({ plan: shiftPlan(seconds), mode, count });
    else if (setIso) onApply({ plan: setDatePlan(setIso), mode, count });
  };

  const setUnit = (unit: ShiftUnit, raw: string) => {
    const n = Math.max(0, Math.min(UNIT_MAX[unit], Math.trunc(Number(raw) || 0)));
    setAmount(a => ({ ...a, [unit]: n }));
  };
  const oneHour = (direction: ShiftDirection) => setAmount({ ...NO_SHIFT, direction, hours: 1 });
  const after = (f: LibraryFile | null) => (f ? shiftTakenAt(wallClockIso(f.takenMs), seconds) : null);

  return (
    <Modal
      title={t("changedatetime.title", { count: files.length })}
      onClose={onClose}
      width={520}
      actions={
        <>
          <Button variant="default" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button variant="filled" disabled={!ready} title={ready ? undefined : reason} onClick={apply} data-testid="date-apply">
            {mode === "shift" ? t("changedatetime.shiftbutton", { count }) : t("changedatetime.setbutton", { count })}
          </Button>
        </>
      }
    >
      <form
        className="date-form"
        onSubmit={e => {
          e.preventDefault();
          apply();
        }}
      >
        <SegmentedControl<Mode>
          label={t("dateChange.change")}
          value={mode}
          onChange={setMode}
          data={[
            { value: "shift", label: t("changedatetime.shift") },
            { value: "set", label: t("changedatetime.set") },
          ]}
        />
        {dated.length === 0 && <p className="date-note">{t("dateChange.nothingToShift")}</p>}
        {mode === "shift" ? (
          <>
            <p className="date-note">{t("changedatetime.shifthint")}</p>
            <div className="date-row">
              <SegmentedControl<ShiftDirection>
                label={t("changedatetime.direction")}
                value={amount.direction}
                onChange={direction => setAmount(a => ({ ...a, direction }))}
                data={[
                  { value: "earlier", label: t("changedatetime.earlier") },
                  { value: "later", label: t("changedatetime.later") },
                ]}
              />
              <Button size="compact" variant="light" onClick={() => oneHour("earlier")}>
                {t("changedatetime.hourearlier")}
              </Button>
              <Button size="compact" variant="light" onClick={() => oneHour("later")}>
                {t("changedatetime.hourlater")}
              </Button>
            </div>
            <div className="date-units">
              {SHIFT_UNITS.map(unit => (
                <TextInput
                  key={unit}
                  label={t(UNIT_LABEL[unit])}
                  type="number"
                  min={0}
                  max={UNIT_MAX[unit]}
                  step={1}
                  value={String(amount[unit])}
                  onChange={e => setUnit(unit, e.target.value)}
                />
              ))}
            </div>
            <p className={`date-summary${seconds === 0 ? " dim" : ""}`} aria-live="polite">
              {seconds === 0
                ? t("changedatetime.nochange")
                : seconds < 0
                  ? t("changedatetime.summaryearlier", { duration: describeDuration(seconds) })
                  : t("changedatetime.summarylater", { duration: describeDuration(seconds) })}
            </p>
            {oldest && newest && (
              <table className="date-preview" aria-label={t("changedatetime.previewcaption")}>
                <thead>
                  <tr>
                    <th />
                    <th>{t("changedatetime.now")}</th>
                    <th>{t("changedatetime.after")}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>{t("changedatetime.oldest")}</th>
                    <td>{shown(wallClockIso(oldest.takenMs))}</td>
                    <td>{shown(after(oldest))}</td>
                  </tr>
                  {newest !== oldest && (
                    <tr>
                      <th>{t("changedatetime.newest")}</th>
                      <td>{shown(wallClockIso(newest.takenMs))}</td>
                      <td>{shown(after(newest))}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
            {files.length > dated.length && dated.length > 0 && (
              <p className="date-warning">{t("dateChange.skipped", { count: files.length - dated.length })}</p>
            )}
          </>
        ) : (
          <>
            <p className="date-note">{t("changedatetime.sethint")}</p>
            <div className="date-row">
              <TextInput label={t("changedatetime.day")} type="date" value={day} onChange={e => setDay(e.target.value)} required />
              <TextInput
                label={t("changedatetime.time")}
                type="time"
                step={1}
                value={time}
                onChange={e => setTime(e.target.value)}
                description={t("changedatetime.timehint")}
                required
              />
            </div>
            {files.length > 1 && <p className="date-warning">{t("changedatetime.setorderlost")}</p>}
          </>
        )}
        {beside > 0 && !onlyVideos && <p className="date-note">{t("dateChange.videosBeside", { count: beside })}</p>}
        <p className="date-note">{t("dateChange.savedTo", { target: lowerFirst(t(onlyVideos ? VIDEO_SIDECAR_LABEL : TARGET_LABEL[settings.metadataTarget])) })}</p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
