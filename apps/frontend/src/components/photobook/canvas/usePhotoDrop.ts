import type { PhotoBookDocument } from "@librephotos/api-client";
import { useState, type DragEvent, type RefObject } from "react";
import { setPhoto } from "../document/photos";
import { useBook } from "../editor/EditorContext";
import { selectItems } from "../editor/selection";
import type { Box } from "../layout/sizes";
import { carriesPhotoDrag, readPhotoDrag } from "../workspace/photoDrag";
import { insertPreview, sameBoxes } from "./dropPreview";
import { photoAt } from "./geometry";
import { pageAt, pointIn, type StageModel } from "./stageModel";

export type DropTarget = Readonly<{ kind: "frame" | "insert"; boxes: readonly Box[] }>;

const sameTarget = (a: DropTarget | null, b: DropTarget | null) =>
  a === b || (a !== null && b !== null && a.kind === b.kind && sameBoxes(a.boxes, b.boxes));

function dropAt(model: StageModel, document: PhotoBookDocument, element: Element, event: DragEvent) {
  const point = pointIn(model, element, event.clientX, event.clientY);
  const frame = photoAt(model.items, point);
  if (frame !== null) return { point, frame, page: null, target: { kind: "frame" as const, boxes: [frame.box] } };
  const page = pageAt(model, point);
  if (page === null) return null;
  const centre = { x: point.x - page.left, y: point.y };
  const boxes = insertPreview(document, page.pageId, page.left, centre);
  return { point, centre, frame: null, page, target: boxes.length === 0 ? null : { kind: "insert" as const, boxes } };
}

export function usePhotoDrop(model: StageModel, stage: RefObject<HTMLDivElement | null>) {
  const editor = useBook();
  const [target, setTarget] = useState<DropTarget | null>(null);
  const show = (next: DropTarget | null) => setTarget(current => (sameTarget(current, next) ? current : next));

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!carriesPhotoDrag(event) || stage.current === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    show(dropAt(model, editor.document, stage.current, event)?.target ?? null);
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    show(null);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    show(null);
    const photoId = readPhotoDrag(event);
    if (photoId === null || stage.current === null) return;
    event.preventDefault();
    const at = dropAt(model, editor.document, stage.current, event);
    if (at === null) return;
    if (at.frame !== null) {
      const frameId = at.frame.item.id;
      void editor
        .addPhotos([photoId])
        .then(known =>
          editor.commands.change(
            document => setPhoto(document, frameId, photoId, known[photoId]),
            selectItems(editor.document, editor.selection, [frameId])
          )
        );
      return;
    }
    if (at.page === null) return;
    void editor.addPhotosToPage(at.page.pageId, [photoId], at.centre);
  };

  return { target, onDragOver, onDragLeave, onDrop };
}
