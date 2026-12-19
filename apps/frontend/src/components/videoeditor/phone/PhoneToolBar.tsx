import { FileButton, UnstyledButton } from "@mantine/core";
import { IconChevronLeft } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { setDissolve } from "../document/operations";
import { useEditor } from "../editor/EditorContext";
import { NOTHING } from "../editor/selection";
import type { EditorActions } from "../editor/useEditorActions";
import { MUSIC_ACCEPT, useMusicFile } from "../inspector/useMusicFile";
import { mediaMissing } from "../timeline/clipName";
import classes from "./Phone.module.css";
import { TOOL_LOOKS } from "./toolLooks";
import { toolsFor, type ActionTool, type PanelTool, type PhoneTool } from "./tools";

export type PhoneToolBarProps = Readonly<{
  actions: EditorActions;
  onPanel: (tool: PanelTool) => void;
  onAdd: () => void;
}>;

export function PhoneToolBar({ actions, onPanel, onAdd }: PhoneToolBarProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const music = useMusicFile();
  const { selection, document, media } = editor;
  const clipId = selection.kind === "clips" ? selection.ids[0] : undefined;
  const clip = clipId === undefined ? undefined : document.clips.find(other => other.id === clipId);
  const tools = toolsFor(selection, clip, clip !== undefined && mediaMissing(media[clip.photo_id]));
  const run = (id: ActionTool) => {
    switch (id) {
      case "add":
        return onAdd();
      case "text": {
        actions.title();
        return onPanel("titleEdit");
      }
      case "split":
        return actions.split();
      case "duplicate":
        return actions.duplicate();
      case "delete":
        return actions.remove();
      case "remove":
        return music.drop();
      case "removeDissolve": {
        if (selection.kind !== "cut") return undefined;
        const cutId = selection.clipId;
        return editor.commands.change(current => setDissolve(current, cutId, 0), NOTHING);
      }
      case "music":
        return document.music === null ? undefined : editor.commands.select({ kind: "music" });
      case "replace":
        return undefined;
    }
  };
  const button = (tool: PhoneTool) => {
    const look = TOOL_LOOKS[tool.id];
    const content = (
      <>
        {look.icon}
        <span>{t(look.label)}</span>
      </>
    );
    if ((tool.id === "music" && document.music === null) || tool.id === "replace") {
      return (
        <FileButton key={tool.id} accept={MUSIC_ACCEPT} onChange={file => file !== null && music.choose(file)}>
          {props => (
            <UnstyledButton {...props} className={classes.tool} disabled={music.uploading}>
              {content}
            </UnstyledButton>
          )}
        </FileButton>
      );
    }
    return (
      <UnstyledButton
        key={tool.id}
        className={classes.tool}
        onClick={() => {
          if (tool.panel) onPanel(tool.id);
          else run(tool.id);
        }}
      >
        {content}
      </UnstyledButton>
    );
  };
  return (
    <nav className={classes.toolbar} aria-label={t("movieEditor.tools")}>
      {selection.kind !== "none" && (
        <>
          <UnstyledButton
            className={classes.back}
            aria-label={t("movieEditor.back")}
            onClick={() => editor.commands.select(NOTHING)}
          >
            <IconChevronLeft size={26} />
          </UnstyledButton>
          <span className={classes.toolSeparator} />
        </>
      )}
      <div className={classes.tools}>{tools.map(button)}</div>
    </nav>
  );
}
