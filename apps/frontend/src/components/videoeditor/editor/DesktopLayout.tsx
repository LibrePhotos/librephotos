import { ActionIcon, Tooltip } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { ClipBrowser } from "../browser/ClipBrowser";
import { ExportCard } from "../export/ExportCard";
import { MakeMovieButton } from "../export/MakeMovieButton";
import type { MakeMovie } from "../export/useMakeMovie";
import { Inspector } from "../inspector/Inspector";
import { Timeline } from "../timeline/Timeline";
import { ToolRow } from "../timeline/ToolRow";
import { AspectMenu } from "../topbar/AspectMenu";
import { MovieName } from "../topbar/MovieName";
import { SaveState } from "../topbar/SaveState";
import topClasses from "../topbar/TopBar.module.css";
import { UndoRedo } from "../topbar/UndoRedo";
import { Stage } from "../viewer/Stage";
import { Transport } from "../viewer/Transport";
import viewerClasses from "../viewer/Viewer.module.css";
import { useEditor } from "./EditorContext";
import { EmptyMovie } from "./EmptyMovie";
import type { EditorActions } from "./useEditorActions";
import classes from "./Workspace.module.css";

export type LayoutProps = Readonly<{
  actions: EditorActions;
  make: MakeMovie;
  onAdd: () => void;
  onMusic: () => void;
  onClose: () => void;
}>;

export function DesktopLayout({
  actions,
  make,
  onAdd,
  onMusic,
  onClose,
  compact,
}: LayoutProps & Readonly<{ compact: boolean }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  const stage = useRef<HTMLDivElement>(null);
  const empty = editor.document.clips.length === 0;
  return (
    <div className={classes.desktop} data-compact={compact || undefined}>
      <header className={topClasses.bar}>
        <Tooltip label={t("movieEditor.back")}>
          <ActionIcon variant="subtle" color="gray" size="lg" aria-label={t("movieEditor.back")} onClick={onClose}>
            <IconArrowLeft size={20} />
          </ActionIcon>
        </Tooltip>
        <MovieName />
        <SaveState />
        <span className={topClasses.spacer} />
        <UndoRedo />
        <span className={topClasses.separator} />
        <AspectMenu />
        <MakeMovieButton make={make} />
      </header>
      <div className={classes.upper}>
        {!compact && <ClipBrowser />}
        <div className={viewerClasses.viewer} ref={stage}>
          <Stage />
          <Transport stage={() => stage.current} />
        </div>
        {!compact && <Inspector />}
      </div>
      <ToolRow actions={actions} onAdd={onAdd} />
      <div className={classes.timelineArea}>
        {empty ? <EmptyMovie onAdd={onAdd} /> : <Timeline onAdd={onAdd} onMusic={onMusic} />}
      </div>
      <ExportCard make={make} />
    </div>
  );
}
