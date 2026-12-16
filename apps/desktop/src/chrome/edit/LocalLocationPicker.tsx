import { placeLabel } from "@librephotos/local-db";
import { useMemo } from "react";
import { useT, t as translate } from "../../i18n";
import { placesLookup, placesSearch, type LatLon } from "../../ipc";
import type { MetadataTarget } from "../../edits/settings";
import { PickerDialog, type LocationRemoval, type LocationSource } from "../server/LocationPicker";

const SEARCH_RESULTS = 8;
const LOCAL_SEARCH_DELAY_MS = 120;

export const LOCAL_PLACES: LocationSource = {
  search: async query => (await placesSearch(query, SEARCH_RESULTS)).map(p => ({ at: { lat: p.lat, lon: p.lon }, name: placeLabel(p) })),
  nameAt: async at => {
    const [found] = await placesLookup([at]);
    return found ? placeLabel(found) : null;
  },
  minQuery: 2,
  delayMs: LOCAL_SEARCH_DELAY_MS,
};

const REMOVE_FILE = { app: "none", sidecar: "sidecar", file: "file" } as const satisfies Record<MetadataTarget, string>;

export const removeMessage = (target: MetadataTarget): string =>
  `${translate("locationpicker.remove_message")} ${translate(`locationpicker.remove_file.${REMOVE_FILE[target]}`)}`;

export function LocalLocationPicker({
  initial,
  initialPlace,
  onlineMaps,
  target,
  onSave,
  onRemove,
  onClose,
}: {
  initial: LatLon | null;
  initialPlace: string | null;
  onlineMaps: boolean;
  target: MetadataTarget;
  onSave(at: LatLon): Promise<boolean>;
  onRemove(): Promise<boolean>;
  onClose(): void;
}) {
  const t = useT();
  const removal = useMemo<LocationRemoval>(() => ({ message: removeMessage(target), run: onRemove }), [target, onRemove]);
  return (
    <PickerDialog
      title={t("lightbox.sidebar.pick_location")}
      source={LOCAL_PLACES}
      initial={initial}
      initialPlace={initialPlace}
      onlineMaps={onlineMaps}
      note={null}
      removal={removal}
      onSave={onSave}
      onClose={onClose}
    />
  );
}
