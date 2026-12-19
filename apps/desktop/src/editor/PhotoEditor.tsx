import "./editorStyles";
import { useEditor } from "@librephotos/photo-editor/EditorContext";
import type { Recipe } from "@librephotos/photo-editor/engine/recipe";
import { EditorWorkspace } from "@librephotos/photo-editor/shell/EditorWorkspace";
import { useEditSource } from "@librephotos/photo-editor/useEditSource";
import { ActionIcon, Button, MantineProvider, Text, Tooltip } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { IconArrowLeft } from "@tabler/icons-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Notify } from "../chrome/Overlays";
import { openPictureEdit, type OpenedPictureEdit } from "../edits/pictureEdits";
import { useT } from "../i18n";
import { imageUrl, type FileEntry } from "../ipc";
import { errorText } from "../lib/infoCache";
import { EditorPhotoContext } from "./editorPhoto";
import { editorCssVariables, editorTheme } from "./editorTheme";
import { PageLoader, TOOLBAR_BUTTON, TOOLBAR_ICON_SIZE } from "./hostControls";
import { showEditorMessagesWith } from "./hostMessages";
import { leaveEditSources } from "./sources";
import "./PhotoEditor.css";

type Props = { file: FileEntry; onServer: boolean; notify: Notify; onClose(): void };

export function PhotoEditor({ file, onServer, notify, onClose }: Props) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => showEditorMessagesWith(notify), [notify]);
  useEffect(() => root.current?.focus(), []);
  useEffect(() => leaveEditSources, []);
  return (
    <MantineProvider theme={editorTheme} forceColorScheme="dark" defaultColorScheme="dark" cssVariablesResolver={editorCssVariables}>
      <div ref={root} className="photo-editor lp-dark" role="dialog" aria-modal="true" aria-label={t("editor.open")} tabIndex={-1}>
        <EditorLoader file={file} onServer={onServer} onClose={onClose} />
      </div>
    </MantineProvider>
  );
}

type Opened = { status: "loading" } | { status: "ready"; photo: OpenedPictureEdit } | { status: "failed"; error: string };

function useOpenedEdit(path: string): [Opened, () => void] {
  const [opened, setOpened] = useState<Opened>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setOpened({ status: "loading" });
    openPictureEdit(path).then(
      photo => live && setOpened({ status: "ready", photo }),
      (err: unknown) => live && setOpened({ status: "failed", error: errorText(err) }),
    );
    return () => {
      live = false;
    };
  }, [path, attempt]);
  return [opened, () => setAttempt(n => n + 1)];
}

function EditorLoader({ file, onServer, onClose }: Omit<Props, "notify">) {
  const t = useT();
  const [opened, openAgain] = useOpenedEdit(file.path);
  const { source, failed, retry } = useEditSource(file.path);
  if (opened.status === "ready" && source) {
    const { edit, earlier, stamp } = opened.photo;
    const fullSize = { width: source.header.full_width, height: source.header.full_height };
    return (
      <EditorPhotoContext.Provider value={{ stamp, fullSize }}>
        <EditorWorkspace
          photoId={file.path}
          fileName={file.name}
          edit={edit}
          source={source}
          onClose={onClose}
          notice={
            <>
              {earlier && <EarlierEdit recipe={earlier} />}
              {onServer && <Notice>{t("editor.staysHere")}</Notice>}
            </>
          }
        />
      </EditorPhotoContext.Provider>
    );
  }
  const error = opened.status === "failed" ? opened.error : failed ? t("editor.renderFailed") : null;
  return (
    <EditorFrame onClose={onClose}>
      {error === null ? (
        <>
          <img className="photo-editor-placeholder" src={imageUrl(file, "thumb")} alt="" />
          <PageLoader label={t("editor.loading")} />
        </>
      ) : (
        <div className="photo-editor-failed" role="alert">
          <Text>{t("editor.openFailed", { error })}</Text>
          <Button
            variant="light"
            onClick={() => {
              if (opened.status === "failed") openAgain();
              if (failed) retry();
            }}
          >
            {t("lightbox.videoerror.retry")}
          </Button>
          <Button variant="subtle" color="gray" onClick={onClose}>
            {t("editor.backToPhoto")}
          </Button>
        </div>
      )}
    </EditorFrame>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="photo-editor-notice" role="note">
      {children}
    </div>
  );
}

function EarlierEdit({ recipe }: { recipe: Recipe }) {
  const t = useT();
  const { commands } = useEditor();
  const [used, setUsed] = useState(false);
  if (used) return null;
  return (
    <Notice>
      <span>{t("editor.earlier")}</span>
      <Button
        size="compact-xs"
        variant="light"
        onClick={() => {
          commands.apply("import", recipe);
          setUsed(true);
        }}
      >
        {t("editor.useEarlier")}
      </Button>
    </Notice>
  );
}

function EditorFrame({ onClose, children }: { onClose(): void; children: ReactNode }) {
  const t = useT();
  useHotkeys([["Escape", onClose]]);
  return (
    <div className="photo-editor-frame">
      <div className="photo-editor-bar">
        <Tooltip label={t("editor.close")} position="bottom">
          <ActionIcon {...TOOLBAR_BUTTON} aria-label={t("editor.close")} onClick={onClose}>
            <IconArrowLeft size={TOOLBAR_ICON_SIZE} />
          </ActionIcon>
        </Tooltip>
      </div>
      <div className="photo-editor-waiting">{children}</div>
    </div>
  );
}
