import { useState, type DragEvent } from "react";
import { PHOTO_DRAG_TYPE } from "../browser/LibraryTile";
import { useEditor } from "../editor/EditorContext";
import type { TimelineFrame } from "./frame";
import { insertionIndex } from "./geometry";

function idsOf(event: DragEvent): string[] {
  try {
    const parsed: unknown = JSON.parse(event.dataTransfer.getData(PHOTO_DRAG_TYPE));
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

const carries = (event: DragEvent) => event.dataTransfer.types.includes(PHOTO_DRAG_TYPE);

export function useLibraryDrop(frame: TimelineFrame | null) {
  const editor = useEditor();
  const [slot, setSlot] = useState<number | null>(null);
  const slotAt = (event: DragEvent) => {
    if (frame === null) return 0;
    const rect = frame.content.current?.getBoundingClientRect();
    return insertionIndex(frame.boxes, event.clientX - (rect?.left ?? 0), -1);
  };
  return {
    slot,
    onDragOver: (event: DragEvent) => {
      if (!carries(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      const next = slotAt(event);
      if (next !== slot) setSlot(next);
    },
    onDragLeave: (event: DragEvent) => {
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
      setSlot(null);
    },
    onDrop: (event: DragEvent) => {
      if (!carries(event)) return;
      event.preventDefault();
      const ids = idsOf(event);
      const at = slotAt(event);
      setSlot(null);
      if (ids.length > 0) void editor.addPhotos(ids, at);
    },
  };
}
