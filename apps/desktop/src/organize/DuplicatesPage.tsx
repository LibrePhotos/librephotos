import type { DuplicateCandidate } from "@librephotos/local-db";
import { IconCheck, IconCopy, IconPhoto } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import type { Notify } from "../chrome/Overlays";
import { statPaths } from "../db/seams";
import { moveToTrash, restoreFromTrash } from "../edits/localFlags";
import { useT } from "../i18n";
import { imageUrl } from "../ipc";
import { baseName, formatBytes, formatShortDate } from "../lib/format";
import { errorText } from "../lib/infoCache";
import { fileOf } from "../library/api";
import { useLibraryProgress } from "../library/hooks";
import { Button, Loader } from "../ui/Button";
import { Badge, Card, EmptyState, Progress } from "../ui/Display";
import { Modal } from "../ui/Modal";
import { PageHeader } from "../ui/PageHeader";
import { SegmentedControl } from "../ui/Toggles";
import { dismissGroup, useDuplicates } from "./data";
import { checkedTrashPlan, type DuplicateGroup, type DuplicateKind } from "./duplicates";
import "./Duplicates.css";

type Filter = "pending" | "dismissed";

const KIND_ICON = { exact_copy: IconCopy, visual_duplicate: IconPhoto } as const;
const KIND_TONE = { exact_copy: "red", visual_duplicate: "orange" } as const;

function Thumb({ row, className }: { row: DuplicateCandidate; className?: string }) {
  const file = fileOf(row);
  return <img className={className} src={imageUrl(file, "thumb", 0, 0, "low")} alt="" loading="lazy" decoding="async" draggable={false} />;
}

function KindBadge({ kind, count }: { kind: DuplicateKind; count: number }) {
  const t = useT();
  const I = KIND_ICON[kind];
  return (
    <Badge tone={KIND_TONE[kind]} title={t(`duplicates.types.${kind}`)}>
      <I size={12} stroke={2} aria-hidden="true" />
      {count}
    </Badge>
  );
}

function GroupCard({ group, dismissed, onOpen }: { group: DuplicateGroup; dismissed: boolean; onOpen(): void }) {
  const t = useT();
  return (
    <div className={`dupe-card${dismissed ? " dimmed" : ""}`} data-testid="duplicate-group">
      <button type="button" className="dupe-previews" aria-label={t("duplicates.reviewgroup")} onClick={onOpen}>
        {group.members.slice(0, 2).map(m => (
          <Thumb key={m.id} row={m} />
        ))}
      </button>
      <div className="dupe-card-foot">
        <KindBadge kind={group.kind} count={group.members.length} />
        <Badge tone={dismissed ? "gray" : "orange"}>{t(dismissed ? "duplicates.dismissed" : "duplicates.pending")}</Badge>
        {group.savings > 1024 * 1024 && (
          <Badge tone="red" title={t("duplicates.potentialSavings")}>
            {formatBytes(group.savings)}
          </Badge>
        )}
      </div>
    </div>
  );
}

function PhotoChoice({ row, selected, onSelect }: { row: DuplicateCandidate; selected: boolean; onSelect(): void }) {
  const t = useT();
  const resolution = row.width && row.height ? `${row.width} × ${row.height}` : t("organize.unknownSize");
  const ext = /\.([^.\\/]+)$/.exec(row.uri ?? "")?.[1]?.toUpperCase();
  return (
    <div className={`dupe-choice${selected ? " selected" : ""}`} data-testid="duplicate-choice">
      <div className="dupe-choice-preview">
        <Thumb row={row} />
      </div>
      <div className="dupe-choice-meta">
        <div className="dupe-choice-row">
          <span className="dupe-choice-res">{resolution}</span>
          <Badge tone={(row.size_bytes ?? 0) > 1024 * 1024 ? "primary" : "gray"}>{formatBytes(row.size_bytes ?? 0)}</Badge>
        </div>
        {row.camera && <div className="dupe-choice-dim">{row.camera}</div>}
        {row.taken_at && <div className="dupe-choice-dim">{formatShortDate(row.taken_at)}</div>}
        <div className="dupe-choice-dim dupe-choice-name" title={row.uri ?? undefined}>
          {baseName(row.uri ?? "")}
        </div>
        {ext && (
          <span>
            <Badge tone="gray" size="xs">
              {ext}
            </Badge>
          </span>
        )}
      </div>
      <Button variant={selected ? "light" : "default"} leftIcon={selected ? IconCheck : undefined} fullWidth onClick={onSelect}>
        {selected ? t("duplicates.selected") : t("duplicates.select")}
      </Button>
    </div>
  );
}

function ReviewDialog({
  group,
  onClose,
  notify,
}: {
  group: DuplicateGroup;
  onClose(): void;
  notify: Notify;
}) {
  const t = useT();
  const [keepId, setKeepId] = useState(group.keepId);
  const [busy, setBusy] = useState(false);
  const keepAndTrash = async () => {
    setBusy(true);
    const paths = group.members.flatMap(m => (m.uri ? [m.uri] : []));
    const stats = await statPaths(paths).catch(() => paths.map(() => null));
    const stamps = new Map(paths.map((p, i) => [p, stats[i] ?? null]));
    const plan = checkedTrashPlan(group, keepId, stamps);
    if (plan.keepChanged) {
      notify(t("organize.keepChanged"), "error");
      setBusy(false);
      onClose();
      return;
    }
    if (plan.changed.length > 0) notify(t("organize.skippedChanged", { count: plan.changed.length }), "error");
    const doomed = plan.trash.flatMap(r => (r.uri ? [{ id: r.id, path: r.uri }] : []));
    try {
      const moved = (await moveToTrash(doomed)).done;
      if (moved.length > 0) {
        notify(t("organize.trashed", { count: moved.length }), "info", {
          label: t("toasts.undo"),
          run: () => {
            restoreFromTrash(moved).catch((err: unknown) => notify(t("selection.undoFailed", { error: errorText(err) }), "error"));
          },
        });
      }
    } catch (err) {
      notify(errorText(err), "error");
    }
    setBusy(false);
    onClose();
  };
  const dismiss = () => {
    dismissGroup(group).then(onClose, (err: unknown) => notify(errorText(err), "error"));
  };
  return (
    <Modal
      title={t("duplicates.review")}
      width={Math.min(980, 260 * group.members.length + 80)}
      onClose={onClose}
      actions={
        <>
          <Button variant="subtle" onClick={dismiss} disabled={busy}>
            {t("duplicates.notduplicates")}
          </Button>
          <span className="dupe-spacer" />
          <Button onClick={onClose} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() => void keepAndTrash()}
            data-testid="duplicates-keep"
          >
            {t("duplicates.keepandtrash")}
          </Button>
        </>
      }
    >
      <p className="dupe-desc">{t(`duplicates.desc.${group.kind}`)}</p>
      <p className="dupe-desc dim">{t("duplicates.selectbest")}</p>
      <div className="dupe-choices">
        {group.members.map(m => (
          <PhotoChoice key={m.id} row={m} selected={m.id === keepId} onSelect={() => setKeepId(m.id)} />
        ))}
      </div>
    </Modal>
  );
}

export function DuplicatesPage({ notify }: { notify: Notify }) {
  const t = useT();
  const state = useDuplicates();
  const progress = useLibraryProgress();
  const [filter, setFilter] = useState<Filter>("pending");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const groups = useMemo(() => state?.groups ?? [], [state]);
  const dismissed = state?.dismissed ?? new Set<string>();
  const pending = groups.filter(g => !dismissed.has(g.key));
  const shown = filter === "pending" ? pending : groups.filter(g => dismissed.has(g.key));
  const opened = groups.find(g => g.key === openKey) ?? null;
  const left = progress?.fingerprinting ?? 0;
  const files = progress?.files ?? 0;
  const savings = pending.reduce((n, g) => n + g.savings, 0);
  return (
    <div className="page-scroll">
      <PageHeader
        title={t("duplicates.title")}
        subtitle={savings > 0 ? `${t("duplicates.subtitle")} · ${formatBytes(savings)}` : t("duplicates.subtitle")}
        loading={state === null}
        actions={
          <SegmentedControl<Filter>
            label={t("duplicates.statusfilter")}
            value={filter}
            onChange={setFilter}
            data={[
              { value: "pending", label: t("duplicates.pending"), count: pending.length },
              { value: "dismissed", label: t("duplicates.dismissed"), count: groups.length - pending.length },
            ]}
          />
        }
      />
      <div className="page-body stack-lg">
        {left > 0 && (
          <Card testId="duplicates-progress">
            <div className="indexing">
              <div className="indexing-text" role="status">
                <span className="indexing-title">{t("organize.fingerprinting")}</span>
                <span className="indexing-sub">{t("foldersPage.read", { read: Math.max(0, files - left), count: files })}</span>
              </div>
              <Progress value={files > 0 ? ((files - left) / files) * 100 : 0} size={6} label={t("organize.fingerprinting")} />
            </div>
          </Card>
        )}
        {state === null ? (
          <div className="dupe-loading">
            <Loader label={t("duplicates.loading")} />
          </div>
        ) : shown.length === 0 ? (
          <EmptyState
            icon={IconCopy}
            title={t("duplicates.noduplicates")}
            description={filter === "pending" && groups.length > 0 ? t("organize.allReviewed") : t("organize.emptyDescription")}
          />
        ) : (
          <div className="dupe-grid">
            {shown.map(g => (
              <GroupCard key={g.key} group={g} dismissed={dismissed.has(g.key)} onOpen={() => setOpenKey(g.key)} />
            ))}
          </div>
        )}
      </div>
      {opened && <ReviewDialog key={opened.key} group={opened} onClose={() => setOpenKey(null)} notify={notify} />}
    </div>
  );
}
