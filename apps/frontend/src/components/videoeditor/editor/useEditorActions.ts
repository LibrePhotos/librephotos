import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { addTitle, splitAt } from "../document/operations";
import { clipIndexAt } from "../document/timeline";
import { deleteSelection, duplicateClips, neighbourCut, trimToPlayhead } from "./commands";
import { useEditor } from "./EditorContext";
import { clipsSelection, NOTHING } from "./selection";

export function useEditorActions() {
  const { t } = useTranslation();
  const editor = useEditor();
  const { engine, commands, skimming } = editor;
  const latestRef = useRef(editor);
  useEffect(() => {
    latestRef.current = editor;
  });
  return useMemo(() => {
    const now = () => engine.time.get();
    const latest = {
      get editor() {
        return latestRef.current;
      },
    };
    return {
      split: () => {
        skimming.release();
        const result = splitAt(latest.editor.document, now());
        if (result.id !== null) commands.change(() => result.document, clipsSelection([result.id]));
      },
      remove: () => {
        const { document, selection } = latest.editor;
        if (selection.kind === "none") return;
        const edit = deleteSelection(document, selection);
        commands.change(() => edit.document, edit.selection);
      },
      duplicate: () => {
        const edit = duplicateClips(latest.editor.document, latest.editor.selection);
        commands.change(() => edit.document, edit.selection);
      },
      title: () => {
        const result = addTitle(latest.editor.document, { text: t("movieEditor.newTitle"), at: now() });
        if (result.id !== null) commands.change(() => result.document, { kind: "title", id: result.id });
      },
      trim: (edge: "start" | "end") => {
        const { document, selection, media } = latest.editor;
        commands.change(() => trimToPlayhead(document, selection, media, now(), edge));
      },
      jump: (direction: 1 | -1) => skimming.seek(neighbourCut(latest.editor.timeline, now(), direction)),
      step: (frames: number) => {
        skimming.release();
        engine.step(frames);
      },
      seek: (time: number) => skimming.seek(time),
      toggle: () => {
        skimming.release();
        engine.toggle();
      },
      deselect: () => commands.select(NOTHING),
      insertionIndex: () => {
        const { document, timeline } = latest.editor;
        if (document.clips.length === 0) return 0;
        return clipIndexAt(timeline, now()) + 1;
      },
    };
  }, [t, commands, engine, skimming]);
}

export type EditorActions = ReturnType<typeof useEditorActions>;
