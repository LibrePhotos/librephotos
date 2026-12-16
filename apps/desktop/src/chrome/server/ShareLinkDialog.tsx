import type { PhotoShare } from "@librephotos/api-client/core";
import { IconAlertTriangle, IconDownload, IconRefresh } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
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
  { days: 7, label: "sharing.days7" },
  { days: 30, label: "sharing.days30" },
  { days: 90, label: "sharing.days90" },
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
  const t = useT();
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
      title={t("sharing.photoLink")}
      width={480}
      onClose={onClose}
      actions={
        <Button variant="default" onClick={onClose}>
          {t("close")}
        </Button>
      }
    >
      <div className="share-body" data-testid="share-link-dialog">
        <p className="section-text">{t("sharing.photoLinkExplanation")}</p>
        {link.status === "creating" && <Loader label={t("share.creating")} />}
        {link.status === "failed" && <p className="share-error">{t("sharing.photoLinkFailed")}</p>}
        {link.status === "closed" && (
          <>
            <p className="share-warn">{t("sharing.linkRevokedElsewhere")}</p>
            <div className="share-actions">
              <Button variant="light" onClick={create}>
                {t("share.createNew")}
              </Button>
            </div>
          </>
        )}
        {link.status === "shown" && (
          <>
            <div className="share-url">
              <input className="field-input" readOnly value={url} aria-label={t("sharing.photoLink")} onFocus={e => e.currentTarget.select()} />
              <CopyButton text={url} label={t("sharing.copyLink")} />
            </div>
            {reach !== "anywhere" && (
              <Alert tone="orange" icon={IconAlertTriangle}>
                <p className="share-reach">{t(REACH_NOTE[reach])}</p>
                {onDownload && (
                  <Button size="xs" variant="default" leftIcon={IconDownload} onClick={onDownload}>
                    {t("sharing.reach.download")}
                  </Button>
                )}
              </Alert>
            )}
            {expired && (
              <p className="share-warn">{t("sharing.linkExpiredHint", { expired: expiryCaption(link.expiresAt) })}</p>
            )}
            {link.replace === "failed" && <p className="share-error">{t("sharing.rotateLinkFailed")}</p>}
            <div className="share-expiry" role="group" aria-label={t("sharing.expiration")}>
              <span className="field-label">{t("sharing.expiration")}</span>
              <div className="share-presets">
                {PRESETS.map(p => (
                  <Button key={p.days} size="xs" variant="light" onClick={() => setExpiry(link, expiryIn(p.days))}>
                    {t(p.label)}
                  </Button>
                ))}
                <Button size="xs" variant="subtle" onClick={() => setExpiry(link, "")}>
                  {t("sharing.never")}
                </Button>
              </div>
              {!expired && <span className="server-dim" data-testid="share-expiry">{expiryCaption(link.expiresAt)}</span>}
            </div>
            {expiryFailed && <p className="share-error">{t("sharing.expirySaveFailed")}</p>}
            {confirm === null ? (
              <div className="share-actions">
                <Button variant="subtle" leftIcon={IconRefresh} loading={link.replace === "running"} onClick={() => setConfirm("rotate")}>
                  {t("sharing.rotateLink")}
                </Button>
                <Button variant="danger" onClick={() => setConfirm("disable")}>
                  {t("sharing.revokeLink")}
                </Button>
              </div>
            ) : (
              <div className="share-confirm" role="alertdialog" aria-label={confirm === "rotate" ? t("sharing.rotateLink") : t("sharing.revokeLink")}>
                <p>{confirm === "rotate" ? t("sharing.rotateLinkConfirm") : t("sharing.revokeLinkConfirm")}</p>
                <div className="share-actions">
                  <Button variant="default" onClick={() => setConfirm(null)}>
                    {t("cancel")}
                  </Button>
                  <Button
                    variant={confirm === "rotate" ? "filled" : "danger"}
                    onClick={() => {
                      setConfirm(null);
                      if (confirm === "rotate") replace(link);
                      else revoke();
                    }}
                  >
                    {confirm === "rotate" ? t("sharing.rotateLink") : t("sharing.revokeLink")}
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
