import type { PhotoShare } from "@librephotos/api-client/core";
import { IconAlertTriangle, IconDownload, IconRefresh } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { Button, Loader } from "../../ui/Button";
import { Alert } from "../../ui/Display";
import { Modal } from "../../ui/Modal";
import { shareServerPhoto } from "../../viewer/serverActions";
import { ShareLinkClosed, ShareWriteDropped } from "../../viewer/shareWrites";
import { useAccountMatches } from "../../viewer/serverPhoto";
import { expiryCaption, expiryIn, isExpired, REACH_NOTE, shareReach, shareUrl } from "../../viewer/shareLink";
import type { ServerEntry } from "../../viewer/source";
import { CopyButton } from "../InfoPanel";
import "./Sections.css";

type LinkState =
  | { status: "creating" }
  | { status: "failed" }
  | { status: "closed" }
  | { status: "shown"; url: string; expiresAt: string; replace: "idle" | "running" | "failed" };

type Confirm = "rotate" | "disable" | null;

const PRESETS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
] as const;

function shownOf(share: PhotoShare): LinkState {
  return share.url ? { status: "shown", url: share.url, expiresAt: share.expires_at ?? "", replace: "idle" } : { status: "failed" };
}

export function ShareLinkDialog({
  file,
  photoId,
  onClose,
  onDownload,
}: {
  file: ServerEntry;
  photoId: string;
  onClose(): void;
  onDownload: (() => void) | null;
}) {
  const [link, setLink] = useState<LinkState>({ status: "creating" });
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [expiryFailed, setExpiryFailed] = useState(false);
  const requested = useRef(false);
  const expiryTurn = useRef(0);
  const live = useRef(true);
  const matches = useAccountMatches(file);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  useEffect(() => {
    if (!matches) onClose();
  }, [matches, onClose]);

  const create = () => {
    setLink({ status: "creating" });
    shareServerPhoto(file, photoId, "enable").then(
      share => live.current && setLink(shownOf(share)),
      () => live.current && setLink({ status: "failed" }),
    );
  };

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    create();
  });

  const failedWrite = (err: unknown, otherwise: () => void) => {
    if (!live.current || err instanceof ShareWriteDropped) return;
    if (err instanceof ShareLinkClosed) setLink({ status: "closed" });
    else otherwise();
  };

  const replace = (state: Extract<LinkState, { status: "shown" }>) => {
    setLink({ ...state, replace: "running" });
    shareServerPhoto(file, photoId, "rotate").then(
      share => {
        if (!live.current) return;
        setLink({ status: "shown", url: share.url ?? state.url, expiresAt: state.expiresAt, replace: share.url ? "idle" : "failed" });
      },
      (err: unknown) => failedWrite(err, () => setLink({ ...state, replace: "failed" })),
    );
  };

  const revoke = () => {
    shareServerPhoto(file, photoId, "disable").then(
      () => live.current && onClose(),
      () => live.current && setLink({ status: "failed" }),
    );
  };

  const setExpiry = (state: Extract<LinkState, { status: "shown" }>, expiresAt: string) => {
    setLink({ ...state, expiresAt });
    setExpiryFailed(false);
    const turn = ++expiryTurn.current;
    shareServerPhoto(file, photoId, "enable", expiresAt || null).then(
      share => {
        if (!live.current || turn !== expiryTurn.current) return;
        setLink(current => (current.status === "shown" ? { ...current, expiresAt: share.expires_at ?? "" } : current));
      },
      (err: unknown) => failedWrite(err, () => setExpiryFailed(true)),
    );
  };

  const url = link.status === "shown" ? shareUrl(file.server.server, link.url) : "";
  const reach = url ? shareReach(url) : "anywhere";
  const expired = link.status === "shown" && isExpired(link.expiresAt);

  return (
    <Modal
      title="Share link"
      width={480}
      onClose={onClose}
      actions={
        <Button variant="default" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="share-body" data-testid="share-link-dialog">
        <p className="section-text">
          Anyone who can open this link can see this photo, without signing in. It does not make the photo public, and you can replace or revoke
          the link at any time.
        </p>
        {link.status === "creating" && <Loader label="Creating the link" />}
        {link.status === "failed" && <p className="share-error">Could not update the share link for this photo.</p>}
        {link.status === "closed" && (
          <>
            <p className="share-warn">Nothing was changed: this link was turned off in another window or on another device.</p>
            <div className="share-actions">
              <Button variant="light" onClick={create}>
                Create a new link
              </Button>
            </div>
          </>
        )}
        {link.status === "shown" && (
          <>
            <div className="share-url">
              <input className="field-input" readOnly value={url} aria-label="Share link" onFocus={e => e.currentTarget.select()} />
              <CopyButton text={url} label="Copy link" />
            </div>
            {reach !== "anywhere" && (
              <Alert tone="orange" icon={IconAlertTriangle}>
                <p className="share-reach">{REACH_NOTE[reach]}</p>
                {onDownload && (
                  <Button size="xs" variant="default" leftIcon={IconDownload} onClick={onDownload}>
                    Download photo
                  </Button>
                )}
              </Alert>
            )}
            {expired && (
              <p className="share-warn">
                {expiryCaption(link.expiresAt)}. Visitors are told the link has expired; pick a new date or Never to open it again.
              </p>
            )}
            {link.replace === "failed" && <p className="share-error">The link could not be replaced. The link above still works.</p>}
            <div className="share-expiry" role="group" aria-label="Expiration (optional)">
              <span className="field-label">Expiration (optional)</span>
              <div className="share-presets">
                {PRESETS.map(p => (
                  <Button key={p.days} size="xs" variant="light" onClick={() => setExpiry(link, expiryIn(p.days))}>
                    {p.label}
                  </Button>
                ))}
                <Button size="xs" variant="subtle" onClick={() => setExpiry(link, "")}>
                  Never
                </Button>
              </div>
              {!expired && <span className="server-dim" data-testid="share-expiry">{expiryCaption(link.expiresAt)}</span>}
            </div>
            {expiryFailed && <p className="share-error">Could not save the expiry. Try again.</p>}
            {confirm === null ? (
              <div className="share-actions">
                <Button variant="subtle" leftIcon={IconRefresh} loading={link.replace === "running"} onClick={() => setConfirm("rotate")}>
                  Replace link
                </Button>
                <Button variant="danger" onClick={() => setConfirm("disable")}>
                  Revoke
                </Button>
              </div>
            ) : (
              <div className="share-confirm" role="alertdialog" aria-label={confirm === "rotate" ? "Replace link" : "Revoke"}>
                <p>
                  {confirm === "rotate"
                    ? "The current link stops working right away. Anyone you sent it to will need the new one."
                    : "The link stops working right away and cannot be restored."}
                </p>
                <div className="share-actions">
                  <Button variant="default" onClick={() => setConfirm(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant={confirm === "rotate" ? "filled" : "danger"}
                    onClick={() => {
                      setConfirm(null);
                      if (confirm === "rotate") replace(link);
                      else revoke();
                    }}
                  >
                    {confirm === "rotate" ? "Replace link" : "Revoke"}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
