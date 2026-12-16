import { IconCopy, IconPlayerPlay } from "@tabler/icons-react";
import { useState } from "react";
import { useT } from "../i18n";
import { imageUrl } from "../ipc";
import { baseName, formatBytes } from "../lib/format";
import type { LibraryFile } from "../library/api";
import { Badge } from "../ui/Display";
import { DetailRow, Section } from "../ui/Panel";
import type { ViewerSource } from "../viewer/source";
import "../chrome/server/Sections.css";

const extOf = (path: string) => /\.([^.\\/]+)$/.exec(path)?.[1]?.toUpperCase() ?? "";

export function LocalFormats({ files, current }: { files: readonly LibraryFile[]; current: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const others = files.filter(f => f.path !== current);
  if (others.length === 0) return null;
  return (
    <>
      <button type="button" className="map-link" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {open ? t("exif.hideFormats") : t("exif.showFormats", { count: others.length })}
      </button>
      {open && (
        <ul className="server-variants" data-testid="file-variants">
          {others.map(f => (
            <li key={f.path}>
              <Badge tone={f.kind === "image" ? "primary" : "gray"} size="xs">
                {f.kind === "raw" ? t("grid.raw") : extOf(f.path)}
              </Badge>
              <span className="server-variant-name" title={f.path}>
                {baseName(f.path)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function LocalDuplicatesRow({ copies }: { copies: readonly LibraryFile[] }) {
  const t = useT();
  if (copies.length === 0) return null;
  return (
    <DetailRow
      icon={IconCopy}
      label={t("exif.duplicates")}
      title={t("exif.duplicates")}
      sub={[t("exif.duplicatesManaged"), ...copies.map(c => (
        <span key={c.id} className="info-path">
          {c.path}
        </span>
      ))]}
    />
  );
}

export function LocalStackSection({
  current,
  members,
  onOpen,
}: {
  current: string;
  members: readonly LibraryFile[];
  onOpen(source: ViewerSource): void;
}) {
  const t = useT();
  if (members.length < 2) return null;
  const title = t("stacks.typelabel.burst");
  const primary = members[Math.floor(members.length / 2)]?.path;
  return (
    <Section title={t("lightbox.sidebar.stack")}>
      <div className="server-stack" data-testid="stack">
        <div className="server-stack-head">
          <Badge tone="gray">
            <IconPlayerPlay size={12} stroke={2} aria-hidden="true" />
            {title}
          </Badge>
          <span className="server-dim">{t("lightbox.sidebar.stackPhotos", { count: members.length })}</span>
        </div>
        <div className="server-thumbs four">
          {members.map((m, i) => {
            const isCurrent = m.path === current;
            const label = t("photoofcount", { index: i + 1, count: members.length });
            const tip = [
              m.width && m.height ? `${m.width} × ${m.height}` : null,
              m.size ? formatBytes(m.size) : null,
              m.path === primary ? t("lightbox.sidebar.primary") : null,
              isCurrent ? null : t("lightbox.sidebar.clickToView"),
            ]
              .filter((part): part is string => part !== null)
              .join(" · ");
            const img = <img src={imageUrl(m, "thumb", 0, 0, "low")} alt="" loading="lazy" draggable={false} />;
            return isCurrent ? (
              <span key={m.path} className="server-thumb current" role="img" aria-label={label} aria-current data-tip={tip}>
                {img}
              </span>
            ) : (
              <button
                key={m.path}
                type="button"
                className="server-thumb"
                aria-label={label}
                data-tip={tip}
                onClick={() => onOpen({ title, files: [...members], index: i })}
              >
                {img}
              </button>
            );
          })}
        </div>
      </div>
    </Section>
  );
}
