import type { ApiClient } from "@librephotos/api-client/core";
import {
  IconAlertTriangle,
  IconCalendarTime,
  IconCheckbox,
  IconChecks,
  IconDotsVertical,
  IconFileMinus,
  IconFolderOpen,
  IconMapPin,
  IconPhoto,
  IconPlus,
  IconStar,
  IconStarOff,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useState } from "react";
import { AddToAlbum, localDestination, serverDestination, type AlbumDestination, type PickTarget } from "../albums/AlbumPicker";
import { addFilesToLocalAlbum, removeFromLocalAlbum, setLocalAlbumCover } from "../albums/localAlbums";
import { asksBeforeDelete, stopAskingBeforeDelete } from "../chrome/deleteConfirm";
import { ConfirmDelete } from "../chrome/Overlays";
import { bulkEdit, bulkTrash, favoritePlan, isEditable, ratingPlan } from "../edits/bulkEdits";
import type { EditPlan } from "../edits/photoEdits";
import { clientFor } from "../edits/serverSync";
import { t, useT } from "../i18n";
import { revealInFolder } from "../ipc";
import { errorText } from "../lib/infoCache";
import { emptyResult, type BulkResult } from "../lib/runBounded";
import { SHOW_IN_FOLDER_KEY, TRASH_KEY } from "../platform";
import { serverUrl, signedInUser } from "../server/session";
import { Button } from "../ui/Button";
import { Alert, Progress } from "../ui/Display";
import { IconButton } from "../ui/IconButton";
import { Menu, type MenuItem } from "../ui/Menu";
import type { LibraryFile } from "./api";
import { ChangeDateTimeModal } from "./ChangeDateTimeModal";
import { SetLocationModal } from "./SetLocationModal";
import { selectionLabel } from "./selection";
import { addFilesToAlbum, type AlbumTarget } from "./serverApi";
import type { JobText, LibrarySelection } from "./useLibrarySelection";
import "./Selection.css";

const photos = (n: number) => t("count.photos", { count: n });
const SHOWN_FAILURES = 5;
const RATINGS = [5, 4, 3, 2, 1, 0] as const;

export function SelectButton({ selecting, onToggle }: { selecting: boolean; onToggle(): void }) {
  useT();
  return (
    <Button
      variant={selecting ? "light" : "neutral"}
      leftIcon={IconCheckbox}
      aria-pressed={selecting}
      title={t("selectionbar.selectphotos")}
      onClick={onToggle}
      data-testid="select-button"
    >
      {t("selectionbar.selectmode")}
    </Button>
  );
}

function summary(done: string, result: BulkResult<LibraryFile>): string {
  const parts = [done];
  if (result.skipped.length > 0) parts.push(t("selection.leftAlone", { count: result.skipped.length }));
  if (result.pending.length > 0) parts.push(t("selection.notStarted", { count: result.pending.length }));
  const text = parts.join(", ");
  return result.stopped ? t("selection.stopped", { text }) : text;
}

const problems = (result: BulkResult<LibraryFile>) => result.failed.length + result.partial.length;

function albumSummary(result: BulkResult<LibraryFile>, title: string): string {
  const added = result.done.length;
  const parts = [
    added === result.total
      ? t("selection.addedAll", { count: added, title })
      : t("selection.addedSome", { added, count: result.total, title }),
  ];
  if (result.skipped.length > 0) parts.push(t("selection.notOnServer", { count: result.skipped.length }));
  if (result.failed.length > 0) parts.push(t("selection.failed", { count: result.failed.length }));
  if (result.pending.length > 0) parts.push(t("selection.notStarted", { count: result.pending.length }));
  const text = parts.join(", ");
  return result.stopped ? t("selection.stopped", { text }) : text;
}

function ratingLabel(rating: number): string {
  if (rating === 0) return t("selectionactions.norating");
  return t("selectionactions.ratingstars", { count: rating });
}

type Account = { server: string; userId: number };
type Dialog = { kind: "date" } | { kind: "location" } | { kind: "album"; server: { account: Account; api: ApiClient } | null } | { kind: "trash" } | null;
export type SelectionAlbum = { id: number; title: string };

export function SelectionBar({
  sel,
  total,
  connected,
  notify,
  album,
}: {
  sel: LibrarySelection;
  total: number;
  connected: boolean;
  notify(text: string, kind?: "error"): void;
  album?: SelectionAlbum;
}) {
  useT();
  const [dialog, setDialog] = useState<Dialog>(null);
  const files = sel.selected;
  const count = files.length;
  const none = count === 0;
  const busy = sel.job !== null;
  const off = none || busy;
  const editable = files.filter(isEditable);
  const anyFavorite = editable.some(f => f.favorite);
  const anyPlain = editable.some(f => !f.favorite);
  const onServer = files.filter(f => f.remote === "present");
  const allSelected = count > 0 && count === total;
  const label = selectionLabel(count);

  const edit = (plan: EditPlan, text: { done(n: number): string }) => {
    const job: JobText = {
      progress: t("selection.saving"),
      done: r => summary(text.done(r.done.length), r),
      failed: r => t("selection.saveFailed", { problems: problems(r), count: r.total }),
    };
    sel.run(job, files, options => bulkEdit(files, plan, options));
  };

  const favorite = (on: boolean) =>
    edit(favoritePlan(on), {
      done: n => (on ? t("selection.favourited", { count: n }) : t("selection.unfavourited", { count: n })),
    });
  const rate = (rating: number) =>
    edit(ratingPlan(rating), {
      done: n => (rating === 0 ? t("selection.ratingCleared", { count: n }) : t("selection.rated", { count: n, rating: ratingLabel(rating) })),
    });

  const trash = () => {
    const chosen = files;
    sel.run(
      {
        progress: t("selection.moving"),
        done: r => summary(t("selection.trashed", { count: r.done.length, trash: t(TRASH_KEY) }), r),
        failed: r => t("selection.trashFailed", { problems: problems(r), count: r.total, trash: t(TRASH_KEY) }),
      },
      chosen,
      options => bulkTrash(chosen, options),
    );
  };
  const askTrash = () => {
    if (count > 1 || asksBeforeDelete()) setDialog({ kind: "trash" });
    else trash();
  };

  const reveal = () => {
    const file = files[0];
    if (file) revealInFolder(file.path).catch((err: unknown) => notify(t("selection.revealFailed", { error: errorText(err) }), "error"));
  };

  const addToAlbum = async (target: AlbumTarget, account: Account, api: ApiClient) => {
    const chosen = files;
    const title = "album" in target ? target.album.title : target.title;
    sel.run(
      {
        progress: t("selection.lookingUp"),
        done: r => albumSummary(r, title),
        failed: r => albumSummary(r, title),
      },
      chosen,
      options => addFilesToAlbum(chosen, target, api, account.userId, options),
    );
  };
  const addToLocal = async (target: PickTarget) => {
    const chosen = files;
    const title = "album" in target ? target.album.title : target.title;
    let text = "";
    sel.run(
      { progress: t("selection.adding"), done: () => text, failed: () => text },
      chosen,
      async () => {
        try {
          const summary = await addFilesToLocalAlbum(target, chosen);
          text = summary.text;
          if (!summary.error) return { ...emptyResult<LibraryFile>(chosen.length), done: [...chosen] };
        } catch (err) {
          text = t("albums.addFailed", { title, error: errorText(err) });
        }
        return { ...emptyResult<LibraryFile>(chosen.length), failed: chosen.map(item => ({ item, error: text })) };
      },
    );
  };
  const openAlbum = () => {
    const server = serverUrl();
    const userId = signedInUser();
    if (!connected || server === null || userId === null) {
      setDialog({ kind: "album", server: null });
      return;
    }
    const account = { server, userId };
    setDialog({ kind: "album", server: { account, api: clientFor(account) } });
  };
  const destinations = (server: { account: Account; api: ApiClient } | null): AlbumDestination[] => [
    localDestination(t("library.thisComputer"), addToLocal),
    ...(server
      ? [
          serverDestination(
            t("productName"),
            server.api,
            target => addToAlbum(target, server.account, server.api),
            undefined,
            onServer.length < count ? t("selection.partlyOnServer", { onServer: onServer.length, count }) : t("selection.adds", { count }),
          ),
        ]
      : []),
  ];

  const removeFromAlbum = (from: SelectionAlbum) => {
    const chosen = files;
    let removed = 0;
    sel.run(
      {
        progress: t("selection.removing"),
        done: () => t("toasts.removefromalbum", { count: removed, title: from.title }),
        failed: result => result.failed[0]?.error ?? t("toasts.removefromalbum", { count: removed, title: from.title }),
      },
      chosen,
      async () => {
        try {
          removed = await removeFromLocalAlbum(from.id, chosen);
          return { ...emptyResult<LibraryFile>(chosen.length), done: [...chosen] };
        } catch (err) {
          const error = t("albums.removeFailed", { title: from.title, error: errorText(err) });
          return { ...emptyResult<LibraryFile>(chosen.length), failed: chosen.map(item => ({ item, error })) };
        }
      },
    );
  };
  const setCover = (of: SelectionAlbum) => {
    const file = files[0];
    if (!file) return;
    setLocalAlbumCover(of.id, file.id).then(
      ok => notify(ok ? t("toasts.setcoverphoto") : t("albums.coverGone"), ok ? undefined : "error"),
      (err: unknown) => notify(t("albums.coverFailed", { error: errorText(err) }), "error"),
    );
  };

  const ratingItems: MenuItem[] = RATINGS.map(r => ({
    label: ratingLabel(r),
    onSelect: () => rate(r),
    testId: `rate-${r}`,
  }));
  const groups: MenuItem[][] = [
    [
      ...(anyPlain || !anyFavorite
        ? [{ icon: IconStar, label: t("selection.favourite"), onSelect: () => favorite(true), disabled: off }]
        : []),
      ...(anyFavorite ? [{ icon: IconStarOff, label: t("selection.unfavourite"), onSelect: () => favorite(false), disabled: off }] : []),
      {
        icon: IconStar,
        label: t("selectionactions.setrating"),
        onSelect: () => undefined,
        submenu: ratingItems,
        disabled: off,
        testId: "set-rating",
      },
    ],
    [
      {
        icon: IconCalendarTime,
        label: t("selectionactions.changedatetime"),
        onSelect: () => setDialog({ kind: "date" }),
        disabled: off || editable.length === 0,
      },
      {
        icon: IconMapPin,
        label: t("selectionactions.setlocation"),
        onSelect: () => setDialog({ kind: "location" }),
        disabled: off || editable.length === 0,
        testId: "set-location",
      },
      ...(count === 1 ? [{ icon: IconFolderOpen, label: t(SHOW_IN_FOLDER_KEY), onSelect: reveal, disabled: busy }] : []),
    ],
    ...(album
      ? [
          [
            {
              icon: IconPhoto,
              label: t("selectionactions.albumcover"),
              onSelect: () => setCover(album),
              disabled: busy || count !== 1,
              testId: "set-album-cover",
            },
            { icon: IconFileMinus, label: t("selectionactions.removephotos"), onSelect: () => removeFromAlbum(album), disabled: off },
          ],
        ]
      : []),
    [{ icon: IconTrash, label: t("selection.moveToTrash", { trash: t(TRASH_KEY) }), onSelect: askTrash, disabled: off, danger: true }],
  ];

  return (
    <div className="selection-wrap">
      <div className="selection-bar" role="toolbar" aria-label={t("selectionbar.toolbar")} data-testid="selection-bar">
        <div className="selection-lead">
          <IconButton icon={IconX} label={t("selectionbar.done")} onClick={() => sel.dispatch({ type: "clear" })} disabled={busy} />
          <span className="selection-count" aria-live="polite" data-testid="selection-count">
            {label}
          </span>
          <Button
            variant="subtle"
            size="compact"
            leftIcon={IconChecks}
            disabled={busy || total === 0}
            onClick={() => (allSelected ? sel.dispatch({ type: "deselectAll" }) : sel.selectAll())}
            data-testid="select-all"
          >
            {allSelected ? t("selectionbar.deselect") : t("selectionbar.select")}
          </Button>
        </div>
        {sel.job ? (
          <div className="selection-progress" data-testid="selection-progress">
            <span className="selection-progress-text">
              {t("selection.progress", { label: sel.job.label, finished: sel.job.finished, count: sel.job.total })}
            </span>
            <Progress
              value={(sel.job.finished / Math.max(1, sel.job.total)) * 100}
              size={6}
              label={t("selection.progressLabel", { label: sel.job.label })}
            />
            <Button variant="subtle" size="compact" onClick={sel.stop}>
              {t("services.stop")}
            </Button>
          </div>
        ) : (
          <div className="selection-actions">
            <IconButton
              icon={IconStar}
              label={t("selection.favourite")}
              onClick={() => favorite(true)}
              disabled={off || editable.length === 0}
            />
            <IconButton icon={IconPlus} label={t("modalalbum.title")} onClick={openAlbum} disabled={off} />
            {album && (
              <IconButton icon={IconFileMinus} label={t("selectionactions.removephotos")} onClick={() => removeFromAlbum(album)} disabled={off} />
            )}
            <IconButton icon={IconTrash} label={t("selection.moveToTrash", { trash: t(TRASH_KEY) })} onClick={askTrash} disabled={off} />
            <Menu
              label={t("selectionactions.photoactions")}
              icon={IconDotsVertical}
              heading={t("selection.actionsHeading", { label })}
              groups={groups}
              disabled={busy}
            />
          </div>
        )}
      </div>
      {sel.report && (
        <div className="selection-report">
          <Alert tone="red" icon={IconAlertTriangle} title={sel.report.title}>
            <ul className="selection-failures">
              {sel.report.failures.slice(0, SHOWN_FAILURES).map(f => (
                <li key={f.name}>
                  <strong>{f.name}</strong>: {f.error}
                </li>
              ))}
            </ul>
            {sel.report.failures.length > SHOWN_FAILURES && (
              <div>{t("selection.andMore", { count: sel.report.failures.length - SHOWN_FAILURES })}</div>
            )}
            {sel.report.kept > 0 && <div>{t("selection.keptSelected", { count: sel.report.kept })}</div>}
          </Alert>
          <IconButton icon={IconX} label={t("selection.dismiss")} size="sm" onClick={sel.dismissReport} tipEnd />
        </div>
      )}
      {dialog?.kind === "date" && (
        <ChangeDateTimeModal
          files={files}
          onClose={() => setDialog(null)}
          onApply={change => {
            setDialog(null);
            edit(change.plan, { done: n => t("selection.dateChanged", { count: n }) });
          }}
        />
      )}
      {dialog?.kind === "location" && (
        <SetLocationModal
          files={files}
          onClose={() => setDialog(null)}
          onApply={change => {
            setDialog(null);
            edit(change.plan, { done: n => t("toasts.setlocation", { count: n }) });
          }}
        />
      )}
      {dialog?.kind === "album" && (
        <AddToAlbum
          destinations={destinations(dialog.server)}
          onClose={() => setDialog(null)}
          onAdded={() => setDialog(null)}
          onError={text => notify(text, "error")}
        />
      )}
      {dialog?.kind === "trash" && (
        <ConfirmDelete
          file={null}
          label={count === 1 ? (files[0]?.name ?? photos(1)) : photos(count)}
          offerSkip={count === 1}
          onCancel={() => setDialog(null)}
          onConfirm={dontAsk => {
            if (dontAsk) stopAskingBeforeDelete();
            setDialog(null);
            trash();
          }}
        />
      )}
    </div>
  );
}
