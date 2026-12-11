import { squareThumbnailUrl, type Photo, type StackTypeEnum } from "@librephotos/api-client/core";
import {
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconFile,
  IconFileText,
  IconLayersLinked,
  IconPhoto,
  IconPlayerPlay,
  IconScreenshot,
  IconStack2,
  type Icon,
} from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { remoteMediaUrl } from "../../ipc";
import { formatBytes } from "../../lib/format";
import { errorText } from "../../lib/infoCache";
import { Badge } from "../../ui/Display";
import { DetailRow, Section } from "../../ui/Panel";
import {
  accountOf,
  categoryOf,
  fileNameOf,
  ownsPhoto,
  setServerCategory,
  similarRefs,
  stackRefs,
  variantLabel,
  variantsOf,
  type Category,
} from "../../viewer/serverActions";
import { serverSource, type ServerEntry, type ViewerSource } from "../../viewer/source";
import type { Notify } from "../Overlays";
import "./Sections.css";

export type OpenSource = (source: ViewerSource) => void;

const SIMILAR_SHOWN = 6;

function Thumb({ src, label, current, onClick, tip }: { src: string; label: string; current?: boolean; onClick?: () => void; tip?: string }) {
  const img = <img src={remoteMediaUrl(src)} alt="" loading="lazy" draggable={false} />;
  if (!onClick) {
    return (
      <span className={`server-thumb${current ? " current" : ""}`} role="img" aria-label={label} aria-current={current || undefined} data-tip={tip}>
        {img}
      </span>
    );
  }
  return (
    <button type="button" className="server-thumb" aria-label={label} data-tip={tip} onClick={onClick}>
      {img}
    </button>
  );
}

export function SimilarSection({ file, photo, onOpen }: { file: ServerEntry; photo: Photo; onOpen: OpenSource }) {
  const refs = similarRefs(photo);
  if (refs.length === 0) return null;
  const shown = refs.slice(0, SIMILAR_SHOWN);
  return (
    <Section title="Similar photos">
      <div className="server-thumbs three" data-testid="similar-photos">
        {shown.map((ref, i) => (
          <Thumb
            key={ref.imageHash}
            src={squareThumbnailUrl(file.server.server, ref.imageHash)}
            label={`Photo ${i + 1} of ${shown.length}`}
            onClick={() => onOpen(serverSource("Similar photos", refs, i, accountOf(file)))}
          />
        ))}
      </div>
    </Section>
  );
}

const STACK_ICON: Record<StackTypeEnum, Icon> = {
  raw_jpeg: IconFile,
  burst: IconPlayerPlay,
  bracket: IconLayersLinked,
  live_photo: IconPhoto,
  manual: IconStack2,
};

const STACK_LABEL: Record<StackTypeEnum, string> = {
  raw_jpeg: "RAW + JPEG pair",
  live_photo: "Live Photo",
  burst: "Burst sequence",
  bracket: "Exposure bracket",
  manual: "Manual stack",
};

export function StackSection({ file, photo, onOpen }: { file: ServerEntry; photo: Photo; onOpen: OpenSource }) {
  const stacks = photo.stacks ?? [];
  if (stacks.length === 0) return null;
  return (
    <Section title={stacks.length === 1 ? "Stack" : "Stacks"}>
      {stacks.length > 1 && <p className="section-text">This photo belongs to multiple groupings</p>}
      {stacks.map(stack => {
        const I = STACK_ICON[stack.type];
        const refs = stackRefs(stack);
        return (
          <div key={stack.id} className="server-stack" data-testid="stack">
            <div className="server-stack-head">
              <Badge tone="gray">
                <I size={12} stroke={2} aria-hidden="true" />
                {STACK_LABEL[stack.type]}
              </Badge>
              <span className="server-dim">{stack.photo_count} photos</span>
            </div>
            <div className="server-thumbs four">
              {stack.photos.map((p, i) => {
                const current = p.id === photo.id;
                const tip = [
                  p.width && p.height ? `${p.width} × ${p.height}` : null,
                  p.size ? formatBytes(p.size) : null,
                  p.is_primary ? "Primary" : null,
                  current ? null : "Click to view",
                ]
                  .filter((part): part is string => part !== null)
                  .join(" · ");
                return (
                  <Thumb
                    key={p.id}
                    src={squareThumbnailUrl(file.server.server, p.image_hash)}
                    label={`Photo ${i + 1} of ${stack.photos.length}`}
                    current={current}
                    tip={tip}
                    onClick={current ? undefined : () => onOpen(serverSource(STACK_LABEL[stack.type], refs, i, accountOf(file)))}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </Section>
  );
}

export function FileFormats({ photo }: { photo: Pick<Photo, "file_variants" | "image_path"> }) {
  const [open, setOpen] = useState(false);
  const { formats } = variantsOf(photo);
  if (formats.length === 0) return null;
  return (
    <>
      <button type="button" className="map-link" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {open ? "Hide formats" : `+${formats.length} ${formats.length === 1 ? "format" : "formats"}`}
      </button>
      {open && (
        <ul className="server-variants" data-testid="file-variants">
          {formats.map(v => (
            <li key={v.hash}>
              <Badge tone={v.type === "image" ? "primary" : "gray"} size="xs">
                {variantLabel(v)}
              </Badge>
              <span className="server-variant-name">{v.filename || fileNameOf(v.path)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function DuplicatesRow({ photo }: { photo: Pick<Photo, "file_variants" | "image_path"> }) {
  const { duplicates } = variantsOf(photo);
  if (duplicates.length === 0) return null;
  return (
    <DetailRow
      icon={IconCopy}
      label="Duplicates"
      title="Duplicates"
      sub={["This photo has multiple file copies. Manage duplicates via the Duplicates page.", ...duplicates.map(p => <span className="info-path">{p}</span>)]}
    />
  );
}

const CATEGORY_LABEL: Record<Category, string> = { photo: "Photo", screenshot: "Screenshot", document: "Document" };
const CATEGORY_ICON: Record<Category, Icon> = { photo: IconPhoto, screenshot: IconScreenshot, document: IconFileText };
const CATEGORIES: readonly Category[] = ["photo", "screenshot", "document"];

type CategoryState = { hash: string; category: Category; source: "user" | "auto" };

export function CategoryMenu({ file, photo, notify }: { file: ServerEntry; photo: Photo; notify: Notify }) {
  const [open, setOpen] = useState(false);
  const [optimistic, setOptimistic] = useState<CategoryState | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const fromServer: CategoryState = {
    hash: photo.image_hash,
    category: categoryOf(photo),
    source: photo.category_source === "user" ? "user" : "auto",
  };
  useEffect(() => setOptimistic(null), [fromServer.hash, fromServer.category, fromServer.source]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && rootRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  const flaggedVideo = photo.video && (photo.is_screenshot || photo.is_document);
  if (!ownsPhoto(file, photo) || (photo.video && !flaggedVideo)) return null;
  const state = optimistic?.hash === fromServer.hash ? optimistic : fromServer;
  const apply = (next: CategoryState, undo: CategoryState | null) => {
    setOptimistic(next);
    setServerCategory(file, next.source === "auto" ? "auto" : next.category).then(
      () => {
        if (!undo) return;
        notify(`Marked as ${CATEGORY_LABEL[next.category].toLowerCase()}`, "info", { label: "Undo", run: () => apply(undo, null) });
      },
      (err: unknown) => {
        setOptimistic(null);
        notify(`The category could not be changed: ${errorText(err)}`, "error");
      },
    );
  };
  const label = CATEGORY_LABEL[state.category];
  return (
    <span className="category-menu" ref={rootRef}>
      <button
        type="button"
        className="category-trigger"
        aria-label={`Category: ${label}. Change category`}
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        {label}
        <IconChevronDown size={12} stroke={2} aria-hidden="true" />
      </button>
      {open && (
        <div className="menu category-dropdown lp-app-scheme" role="menu" aria-label="Category">
          <div className="category-note">{state.source === "user" ? "Set by you" : "Detected automatically"}</div>
          {CATEGORIES.map(category => {
            const I = CATEGORY_ICON[category];
            const isCurrent = category === state.category;
            return (
              <button
                key={category}
                type="button"
                role="menuitemradio"
                aria-checked={isCurrent}
                className="menu-item"
                disabled={photo.video && category !== "photo"}
                title={photo.video && category !== "photo" ? "A video can only be marked as a photo" : undefined}
                onClick={() => {
                  setOpen(false);
                  if (!isCurrent) apply({ hash: state.hash, category, source: "user" }, state);
                }}
              >
                <I size={18} stroke={1.75} aria-hidden="true" />
                <span className="menu-label">{CATEGORY_LABEL[category]}</span>
                {isCurrent && <IconCheck size={14} stroke={2} aria-hidden="true" />}
              </button>
            );
          })}
          <div className="menu-sep" role="separator" />
          <div className="category-note">Your choice is kept, even when the library is rescanned or Classify Media runs again.</div>
        </div>
      )}
    </span>
  );
}
