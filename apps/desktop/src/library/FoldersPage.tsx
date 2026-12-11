import { IconFolder, IconFolderOpen, IconFolderPlus, IconFolders, IconPhoto, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { Trans } from "react-i18next";
import { useT } from "../i18n";
import { revealInFolder } from "../ipc";
import { errorText } from "../lib/infoCache";
import { Button } from "../ui/Button";
import { Badge, Card, EmptyState, Progress } from "../ui/Display";
import { Menu } from "../ui/Menu";
import { Modal } from "../ui/Modal";
import { PageHeader } from "../ui/PageHeader";
import type { LibraryProgress, Root } from "./api";
import { SHOW_IN_FOLDER_KEY } from "../platform";
import "./Pages.css";

export function folderName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

function FolderRow({
  root,
  indexing,
  onShow,
  onRemove,
  notify,
}: {
  root: Root;
  indexing: boolean;
  onShow(): void;
  onRemove(): void;
  notify(text: string, kind?: "error"): void;
}) {
  const t = useT();
  return (
    <div className="folder-row" data-testid="folder-row">
      <IconFolder className="folder-row-icon" size={20} stroke={1.5} aria-hidden="true" />
      <div className="folder-row-text">
        <div className="folder-row-title">
          <span className="folder-row-path">{root.path}</span>
          {indexing && (
            <Badge size="xs" tone="primary">
              {t("foldersPage.indexing")}
            </Badge>
          )}
        </div>
        <div className="folder-row-sub">{t("foldersPage.items", { count: root.fileCount })}</div>
      </div>
      <Menu
        label={t("foldersPage.actions", { name: folderName(root.path) })}
        triggerClassName="small"
        groups={[
          [
            { icon: IconPhoto, label: t("foldersPage.showPhotos"), onSelect: onShow },
            {
              icon: IconFolderOpen,
              label: t(SHOW_IN_FOLDER_KEY),
              onSelect: () => revealInFolder(root.path).catch((err: unknown) => notify(t("foldersPage.revealFailed", { error: errorText(err) }), "error")),
            },
          ],
          [{ icon: IconTrash, label: t("foldersPage.remove"), onSelect: onRemove, danger: true }],
        ]}
      />
    </div>
  );
}

export function FoldersPage({
  roots,
  progress,
  onAdd,
  onShow,
  onRemove,
  notify,
}: {
  roots: Root[];
  progress: LibraryProgress | null;
  onAdd(): void;
  onShow(root: Root): void;
  onRemove(root: Root): void;
  notify(text: string, kind?: "error"): void;
}) {
  const t = useT();
  const [confirm, setConfirm] = useState<Root | null>(null);
  const indexing = progress !== null && (progress.walking || progress.pending > 0);
  const total = roots.reduce((n, r) => n + r.fileCount, 0);
  const read = progress ? Math.max(0, progress.files - progress.pending) : 0;
  return (
    <div className="page-scroll">
      <PageHeader
        narrow
        title={t("folders")}
        subtitle={t("foldersPage.subtitle", { folders: t("foldersPage.folderCount", { count: roots.length }), items: t("foldersPage.totalItems", { count: total }) })}
        actions={
          <Button variant="filled" leftIcon={IconFolderPlus} onClick={onAdd}>
            {t("foldersPage.add")}
          </Button>
        }
      />
      <div className="page-body narrow stack-lg">
        {indexing && progress && (
          <Card testId="folders-progress">
            <div className="indexing">
              <div className="indexing-text" role="status">
                <span className="indexing-title">{progress.walking ? t("foldersPage.looking") : t("foldersPage.reading")}</span>
                <span className="indexing-sub">
                  {progress.walking ? t("foldersPage.found", { count: progress.files }) : t("foldersPage.read", { read, count: progress.files })}
                </span>
              </div>
              <Progress
                value={progress.files > 0 ? (read / progress.files) * 100 : 0}
                size={6}
                striped={progress.walking}
                label={t("foldersPage.indexing")}
              />
            </div>
          </Card>
        )}
        <Card
          title={t("libraryfolders.title")}
          description={t("foldersPage.description")}
        >
          {roots.length === 0 ? (
            <EmptyState icon={IconFolders} title={t("foldersPage.emptyTitle")} description={t("foldersPage.empty")}>
              <Button variant="light" leftIcon={IconFolderPlus} onClick={onAdd}>
                {t("foldersPage.add")}
              </Button>
            </EmptyState>
          ) : (
            <div className="folder-list">
              {roots.map(r => (
                <FolderRow
                  key={r.id}
                  root={r}
                  indexing={indexing}
                  onShow={() => onShow(r)}
                  onRemove={() => setConfirm(r)}
                  notify={notify}
                />
              ))}
            </div>
          )}
        </Card>
      </div>
      {confirm && (
        <Modal
          title={t("foldersPage.removeTitle", { name: folderName(confirm.path) })}
          onClose={() => setConfirm(null)}
          actions={
            <>
              <Button onClick={() => setConfirm(null)}>{t("cancel")}</Button>
              <Button
                variant="danger"
                onClick={() => {
                  onRemove(confirm);
                  setConfirm(null);
                }}
              >
                {t("foldersPage.removeConfirm")}
              </Button>
            </>
          }
        >
          <Trans
            i18nKey="foldersPage.removeBody"
            count={confirm.fileCount}
            values={{ path: confirm.path }}
            components={{ path: <span className="mono" /> }}
          />
        </Modal>
      )}
    </div>
  );
}
