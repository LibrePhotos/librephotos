import { useEffect, useState } from "react";
import { LOCAL_PLACES } from "../chrome/edit/LocalLocationPicker";
import { PickerDialog } from "../chrome/server/LocationPicker";
import { locationChoice, locationPlan } from "../edits/bulkEdits";
import type { EditPlan } from "../edits/photoEdits";
import { videosBeside } from "../edits/metadataTarget";
import { useAppSettings } from "../edits/settings";
import { useT } from "../i18n";
import type { LatLon } from "../ipc";
import { Checkbox } from "../ui/Toggles";
import { locatedCount, type LibraryFile } from "./api";

export type LocationChange = { plan: EditPlan; count: number };

export function SetLocationModal({
  files,
  onClose,
  onApply,
}: {
  files: readonly LibraryFile[];
  onClose(): void;
  onApply(change: LocationChange): void;
}) {
  const t = useT();
  const [settings] = useAppSettings();
  const total = files.length;
  const [located, setLocated] = useState<number | "failed" | null>(null);
  const [onlyMissing, setOnlyMissing] = useState(true);
  useEffect(() => {
    let live = true;
    void locatedCount(files.map(f => f.path)).then(n => live && setLocated(n), () => live && setLocated("failed"));
    return () => {
      live = false;
    };
  }, [files]);
  const { ready, located: known, missing, mixed, keepExisting, count } = locationChoice(located, total, onlyMissing);
  const beside = videosBeside(files, settings.metadataTarget);

  const note = (
    <div className="picker-bulk" data-testid="bulk-location-choice">
      {mixed && (
        <>
          <p className="section-text">{t("locationpicker.bulk_located", { count: known, total })}</p>
          <Checkbox
            checked={onlyMissing}
            onChange={setOnlyMissing}
            label={t("locationpicker.bulk_only_missing", { count: missing })}
            description={onlyMissing ? undefined : t("locationpicker.bulk_all", { count: total, located: known })}
            testId="bulk-only-missing"
          />
        </>
      )}
      {known > 0 && missing === 0 && <p className="section-text">{t("locationpicker.bulk_all_located", { count: total })}</p>}
      {beside > 0 && <p className="section-text">{t("locationpicker.videos_beside", { count: beside })}</p>}
    </div>
  );

  return (
    <PickerDialog
      title={t("locationpicker.bulk_title", { count: total })}
      source={LOCAL_PLACES}
      initial={null}
      initialPlace={null}
      onlineMaps={settings.onlineMaps}
      note={note}
      removal={null}
      ready={ready}
      saveLabel={t("locationpicker.bulk_save", { count })}
      onSave={(at: LatLon) => {
        onApply({ plan: locationPlan(at, keepExisting), count });
        return Promise.resolve(true);
      }}
      onClose={onClose}
    />
  );
}
