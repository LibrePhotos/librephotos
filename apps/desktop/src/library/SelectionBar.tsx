import type { ApiClient } from "@librephotos/api-client/core";
import {
  IconAlertTriangle,
  IconCalendarTime,
  IconCheckbox,
  IconChecks,
  IconDotsVertical,
  IconFolderOpen,
  IconPlus,
  IconStar,
  IconStarOff,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useState } from "react";
import { AddToAlbum } from "../chrome/edit/PlaceAndServer";
import { asksBeforeDelete, stopAskingBeforeDelete } from "../chrome/deleteConfirm";
import { ConfirmDelete } from "../chrome/Overlays";
import { bulkEdit, bulkTrash, favoritePlan, isEditable, ratingPlan } from "../edits/bulkEdits";
import type { EditPlan } from "../edits/photoEdits";
import { clientFor } from "../edits/serverSync";
import { revealInFolder } from "../ipc";
import { errorText } from "../lib/infoCache";
import type { BulkResult } from "../lib/runBounded";
import { FILE_MANAGER, TRASH } from "../platform";
import { serverUrl, signedInUser } from "../server/session";
import { Button } from "../ui/Button";
import { Alert, Progress } from "../ui/Display";
import { IconButton } from "../ui/IconButton";
import { Menu, type MenuItem } from "../ui/Menu";
import type { LibraryFile } from "./api";
import { ChangeDateTimeModal } from "./ChangeDateTimeModal";
import { selectionLabel } from "./selection";
import { addFilesToAlbum, type AlbumTarget } from "./serverApi";
import type { JobText, LibrarySelection } from "./useLibrarySelection";
import "./Selection.css";

const photos = (n: number) => `${n.toLocaleString()} ${n === 1 ? "photo" : "photos"}`;
const SHOWN_FAILURES = 5;
const RATINGS = [5, 4, 3, 2, 1, 0] as const;

export function SelectButton({ selecting, onToggle }: { selecting: boolean; onToggle(): void }) {
  return (
    <Button
      variant={selecting ? "light" : "neutral"}
      leftIcon={IconCheckbox}
      aria-pressed={selecting}
      title="Select photos"
      onClick={onToggle}
      data-testid="select-button"
    >
      Select
    </Button>
  );
}

function summary(done: string, result: BulkResult<LibraryFile>, skipped = "left as they were"): string {
  const parts = [done];
  if (result.skipped.length > 0) parts.push(`${result.skipped.length.toLocaleString()} ${skipped}`);
  if (result.pending.length > 0) parts.push(`${result.pending.length.toLocaleString()} not started`);
  const text = parts.join(", ");
  return result.stopped ? `Stopped. ${text}` : text;
}

const problems = (result: BulkResult<LibraryFile>) => result.failed.length + result.partial.length;

function albumSummary(result: BulkResult<LibraryFile>, title: string): string {
  const added = result.done.length;
  const parts = [
    added === result.total
      ? `Added ${photos(added)} to ${title}`
      : `Added ${added.toLocaleString()} of ${photos(result.total)} to ${title}`,
  ];
  if (result.skipped.length > 0) parts.push(`${result.skipped.length.toLocaleString()} not on LibrePhotos`);
  if (result.failed.length > 0) parts.push(`${result.failed.length.toLocaleString()} failed`);
  if (result.pending.length > 0) parts.push(`${result.pending.length.toLocaleString()} not started`);
  const text = parts.join(", ");
  return result.stopped ? `Stopped. ${text}` : text;
}

function ratingLabel(rating: number): string {
  if (rating === 0) return "No rating";
  return `${rating} ${rating === 1 ? "star" : "stars"}`;
}

type Account = { server: string; userId: number };
type Dialog = { kind: "date" } | { kind: "album"; account: Account; api: ApiClient } | { kind: "trash" } | null;

export function SelectionBar({
  sel,
  total,
  connected,
  notify,
}: {
  sel: LibrarySelection;
  total: number;
  connected: boolean;
  notify(text: string, kind?: "error"): void;
}) {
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
      progress: "Saving",
      done: r => summary(text.done(r.done.length), r),
      failed: r => `Couldn't save ${problems(r).toLocaleString()} of ${photos(r.total)}`,
    };
    sel.run(job, files, options => bulkEdit(files, plan, options));
  };

  const favorite = (on: boolean) =>
    edit(favoritePlan(on), {
      done: n => (on ? `Added ${photos(n)} to favourites` : `Removed ${photos(n)} from favourites`),
    });
  const rate = (rating: number) =>
    edit(ratingPlan(rating), {
      done: n => (rating === 0 ? `Cleared the rating of ${photos(n)}` : `Rated ${photos(n)} with ${ratingLabel(rating)}`),
    });

  const trash = () => {
    const chosen = files;
    sel.run(
      {
        progress: "Moving",
        done: r => summary(`Moved ${photos(r.done.length)} to the ${TRASH}`, r),
        failed: r => `Couldn't move ${problems(r).toLocaleString()} of ${photos(r.total)} to the ${TRASH}`,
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
    if (file) revealInFolder(file.path).catch((err: unknown) => notify(`Couldn't show the file: ${errorText(err)}`, "error"));
  };

  const addToAlbum = async (target: AlbumTarget, account: Account, api: ApiClient) => {
    const chosen = files;
    const title = "album" in target ? target.album.title : target.title;
    sel.run(
      {
        progress: "Looking up",
        done: r => albumSummary(r, title),
        failed: r => albumSummary(r, title),
      },
      chosen,
      options => addFilesToAlbum(chosen, target, api, account.userId, options),
    );
  };
  const openAlbum = () => {
    const server = serverUrl();
    const userId = signedInUser();
    if (server === null || userId === null) {
      notify("Sign in to LibrePhotos to add photos to an album", "error");
      return;
    }
    const account = { server, userId };
    setDialog({ kind: "album", account, api: clientFor(account) });
  };

  const ratingItems: MenuItem[] = RATINGS.map(r => ({
    label: ratingLabel(r),
    onSelect: () => rate(r),
    testId: `rate-${r}`,
  }));
  const groups: MenuItem[][] = [
    [
      ...(anyPlain || !anyFavorite
        ? [{ icon: IconStar, label: "Favourite", onSelect: () => favorite(true), disabled: off }]
        : []),
      ...(anyFavorite ? [{ icon: IconStarOff, label: "Unfavourite", onSelect: () => favorite(false), disabled: off }] : []),
      {
        icon: IconStar,
        label: "Set rating",
        onSelect: () => undefined,
        submenu: ratingItems,
        disabled: off,
        testId: "set-rating",
      },
    ],
    [
      {
        icon: IconCalendarTime,
        label: "Change date and time…",
        onSelect: () => setDialog({ kind: "date" }),
        disabled: off || editable.length === 0,
      },
      ...(count === 1 ? [{ icon: IconFolderOpen, label: `Show in ${FILE_MANAGER}`, onSelect: reveal, disabled: busy }] : []),
    ],
    [{ icon: IconTrash, label: `Move to ${TRASH}`, onSelect: askTrash, disabled: off, danger: true }],
  ];

  return (
    <div className="selection-wrap">
      <div className="selection-bar" role="toolbar" aria-label="Selection" data-testid="selection-bar">
        <div className="selection-lead">
          <IconButton icon={IconX} label="Done selecting" onClick={() => sel.dispatch({ type: "clear" })} disabled={busy} />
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
            {allSelected ? "Deselect all" : "Select all"}
          </Button>
        </div>
        {sel.job ? (
          <div className="selection-progress" data-testid="selection-progress">
            <span className="selection-progress-text">
              {sel.job.label} {sel.job.finished.toLocaleString()} of {photos(sel.job.total)}…
            </span>
            <Progress
              value={(sel.job.finished / Math.max(1, sel.job.total)) * 100}
              size={6}
              label={`${sel.job.label} the selected photos`}
            />
            <Button variant="subtle" size="compact" onClick={sel.stop}>
              Stop
            </Button>
          </div>
        ) : (
          <div className="selection-actions">
            <IconButton
              icon={IconStar}
              label="Favourite"
              onClick={() => favorite(true)}
              disabled={off || editable.length === 0}
            />
            {connected && <IconButton icon={IconPlus} label="Add to album" onClick={openAlbum} disabled={off} />}
            <IconButton icon={IconTrash} label={`Move to ${TRASH}`} onClick={askTrash} disabled={off} />
            <Menu
              label="Photo actions"
              icon={IconDotsVertical}
              heading={`Photo actions: ${label}`}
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
              <div>and {(sel.report.failures.length - SHOWN_FAILURES).toLocaleString()} more.</div>
            )}
            {sel.report.kept > 0 && <div>The {photos(sel.report.kept)} still to do stay selected, so you can try again.</div>}
          </Alert>
          <IconButton icon={IconX} label="Dismiss" size="sm" onClick={sel.dismissReport} tipEnd />
        </div>
      )}
      {dialog?.kind === "date" && (
        <ChangeDateTimeModal
          files={files}
          onClose={() => setDialog(null)}
          onApply={change => {
            setDialog(null);
            edit(change.plan, { done: n => `Changed the date of ${photos(n)}` });
          }}
        />
      )}
      {dialog?.kind === "album" && (
        <AddToAlbum
          add={target => addToAlbum(target, dialog.account, dialog.api)}
          api={dialog.api}
          inAlbums={new Set()}
          note={
            onServer.length < count
              ? `${onServer.length.toLocaleString()} of ${photos(count)} are on LibrePhotos. Photos it doesn't have are left out.`
              : `Adds ${photos(count)}.`
          }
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
