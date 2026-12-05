import { useMediaQuery } from "@mantine/hooks";
import React from "react";
import { useCompactToolbar } from "../../common/useCompactToolbar";
import type { ConfirmPlan } from "../confirmPlan";
import type { FacesTab } from "../facesTab";
import { SelectionToolbar } from "../SelectionToolbar";
import type { SingleFace } from "../SelectionToolbar";
import type { useSelectedFaceActions } from "./useSelectedFaceActions";
import type { FaceSelection } from "./useVirtualizedGrid";

type Options = Readonly<{
  tab: FacesTab;
  selectedFaces: readonly FaceSelection[];
  plan: ConfirmPlan;
  single: SingleFace | null;
  confirm: () => void;
  clear: () => void;
  name: () => void;
  selection: ReturnType<typeof useSelectedFaceActions>;
}>;

export function useSelectionToolbar({ tab, selectedFaces, plan, single, confirm, clear, name, selection }: Options) {
  const touch = useMediaQuery("(hover: none)", false, { getInitialValueInEffect: false });
  const docked = useCompactToolbar() || touch;
  return (dockedHere: boolean) =>
    selectedFaces.length > 0 && docked === dockedHere ? (
      <SelectionToolbar
        tab={tab}
        count={selectedFaces.length}
        plan={plan}
        docked={docked}
        single={single}
        actions={{
          clear,
          confirm,
          reject: selection.rejectSelected,
          name,
          remove: selection.deleteSelected,
          restore: selection.restoreSelected,
        }}
      />
    ) : null;
}
