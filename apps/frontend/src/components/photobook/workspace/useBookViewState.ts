import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { BookSelection } from "../editor/selection";
import type { BookEditorModel } from "../editor/useBookEditor";
import type { BookPanelId, BookTool, BookView } from "./BookViewContext";
import type { Drafts } from "./drafts";
import { useHistoryJump } from "./historyJump";
import { targetPageOf } from "./targetPage";

type ModeHolder = Readonly<{ commands: BookEditorModel["commands"]; selection: BookSelection }>;

function leaveModes({ commands, selection }: ModeHolder): void {
  if (selection.editing !== null || selection.reposition !== null) {
    commands.select({ ...selection, editing: null, reposition: null });
  }
}

export function useBookViewState(editor: BookEditorModel, layout: BookView["layout"], drafts: Drafts): BookView {
  const [panel, openPanel] = useState<BookPanelId | null>(layout === "desktop" ? "photos" : null);
  const [guides, setGuides] = useState(false);
  const [tool, setTool] = useState<BookTool>("select");
  const [lastClicked, setTargetPage] = useState<string | null>(null);
  const jump = useHistoryJump(editor);
  const { commands, canRedo } = editor;
  const latest = useRef({ jump, commands, selection: editor.selection, canRedo });
  useLayoutEffect(() => {
    latest.current = { jump, commands, selection: editor.selection, canRedo };
  });
  const { document, selection } = editor;
  const targetPage = useMemo(() => targetPageOf(document, selection, lastClicked), [document, selection, lastClicked]);
  return useMemo(
    () => ({
      layout,
      panel,
      openPanel,
      guides,
      setGuides,
      tool,
      setTool,
      targetPage,
      setTargetPage,
      settleDrafts: () => flushSync(() => drafts.settle()),
      registerDraft: drafts.register,
      undo: () => {
        const took = flushSync(() => {
          const discarded = drafts.discard();
          leaveModes(latest.current);
          return discarded;
        });
        if (!took) latest.current.jump.undo();
      },
      redo: () => {
        if (!latest.current.canRedo) return;
        flushSync(() => {
          drafts.settle();
          leaveModes(latest.current);
        });
        latest.current.jump.redo();
      },
    }),
    [layout, panel, guides, tool, targetPage, drafts]
  );
}
