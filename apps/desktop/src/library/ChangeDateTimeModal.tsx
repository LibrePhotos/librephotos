import { useMemo, useState } from "react";
import { isEditable, setDatePlan, shiftPlan } from "../edits/bulkEdits";
import type { EditPlan } from "../edits/photoEdits";
import { TARGET_LABEL, useAppSettings } from "../edits/settings";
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

const UNIT_LABEL: Record<ShiftUnit, string> = { days: "Days", hours: "Hours", minutes: "Minutes", seconds: "Seconds" };

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

const photos = (n: number) => `${n.toLocaleString()} ${n === 1 ? "photo" : "photos"}`;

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
  const [settings] = useAppSettings();
  const editable = useMemo(() => files.filter(isEditable), [files]);
  const dated = useMemo(() => editable.filter(f => f.dated).sort((a, b) => a.takenMs - b.takenMs), [editable]);
  const oldest = dated[0] ?? null;
  const newest = dated.at(-1) ?? null;
  const start = oldest ? wallClockIso(oldest.takenMs) : wallClockIso(Date.now() - new Date().getTimezoneOffset() * 60_000);
  const [mode, setMode] = useState<Mode>(dated.length > 0 ? "shift" : "set");
  const [amount, setAmount] = useState<ShiftAmount>(NO_SHIFT);
  const [day, setDay] = useState(start.slice(0, 10));
  const [time, setTime] = useState(start.slice(11, 19));
  const seconds = shiftSeconds(amount);
  const setIso = setTakenAt(day, time);
  const count = mode === "shift" ? dated.length : editable.length;
  const ready = count > 0 && (mode === "shift" ? seconds !== 0 : setIso !== null);
  const reason = mode === "shift" ? "Enter how far to move the photos" : "Pick a day and a whole time";
  const left = files.length - editable.length;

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
      title={`Change date and time of ${photos(editable.length)}`}
      onClose={onClose}
      width={520}
      actions={
        <>
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="filled" disabled={!ready} title={ready ? undefined : reason} onClick={apply} data-testid="date-apply">
            {mode === "shift" ? `Shift ${photos(count)}` : `Set ${photos(count)}`}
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
          label="Change"
          value={mode}
          onChange={setMode}
          data={[
            { value: "shift", label: "Shift" },
            { value: "set", label: "Set" },
          ]}
        />
        {dated.length === 0 && (
          <p className="date-note">None of the selected photos has a date, so there is nothing to shift. Set gives them one.</p>
        )}
        {mode === "shift" ? (
          <>
            <p className="date-note">
              Move every selected photo by the same amount. Their order and the time between them stay the same.
            </p>
            <div className="date-row">
              <SegmentedControl<ShiftDirection>
                label="Direction"
                value={amount.direction}
                onChange={direction => setAmount(a => ({ ...a, direction }))}
                data={[
                  { value: "earlier", label: "Earlier" },
                  { value: "later", label: "Later" },
                ]}
              />
              <Button size="compact" variant="light" onClick={() => oneHour("earlier")}>
                1 h earlier
              </Button>
              <Button size="compact" variant="light" onClick={() => oneHour("later")}>
                1 h later
              </Button>
            </div>
            <div className="date-units">
              {SHIFT_UNITS.map(unit => (
                <TextInput
                  key={unit}
                  label={UNIT_LABEL[unit]}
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
              {seconds === 0 ? "No change yet" : `${describeDuration(seconds)} ${seconds < 0 ? "earlier" : "later"}`}
            </p>
            {oldest && newest && (
              <table className="date-preview" aria-label="The oldest and newest selected photo, now and after the change">
                <thead>
                  <tr>
                    <th />
                    <th>Now</th>
                    <th>After</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>Oldest</th>
                    <td>{shown(wallClockIso(oldest.takenMs))}</td>
                    <td>{shown(after(oldest))}</td>
                  </tr>
                  {newest !== oldest && (
                    <tr>
                      <th>Newest</th>
                      <td>{shown(wallClockIso(newest.takenMs))}</td>
                      <td>{shown(after(newest))}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
            {editable.length > dated.length && dated.length > 0 && (
              <p className="date-warning">
                {editable.length - dated.length === 1
                  ? "1 of the selected photos has no date and is left alone; use Set to give it one."
                  : `${(editable.length - dated.length).toLocaleString()} of the selected photos have no date and are left alone; use Set to give them one.`}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="date-note">Give every selected photo the same date and time.</p>
            <div className="date-row">
              <TextInput label="Day" type="date" value={day} onChange={e => setDay(e.target.value)} required />
              <TextInput
                label="Time"
                type="time"
                step={1}
                value={time}
                onChange={e => setTime(e.target.value)}
                description="24-hour clock, the photo's local time."
                required
              />
            </div>
            {editable.length > 1 && (
              <p className="date-warning">They will share one time, so their order in the timeline is lost.</p>
            )}
          </>
        )}
        {left > 0 && (
          <p className="date-note">
            {left === 1
              ? "1 video is left alone: the app edits the details of pictures only."
              : `${left.toLocaleString()} videos are left alone: the app edits the details of pictures only.`}
          </p>
        )}
        <p className="date-note">
          Saved {lowerFirst(TARGET_LABEL[settings.metadataTarget])}, as for one picture, and sent to LibrePhotos while you are
          signed in.
        </p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
