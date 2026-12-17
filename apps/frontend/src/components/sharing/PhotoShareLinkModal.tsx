import type { Photo, PhotoShare } from "@librephotos/api-client";
import {
  ActionIcon,
  Button,
  CopyButton,
  FocusTrap,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconCheck as CheckIcon,
  IconCopy as CopyIcon,
  IconDownload,
  IconRefresh as RefreshIcon,
} from "@tabler/icons-react";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LinkClosedError } from "../../api_client/linkWrites";
import { usePhotoShareMutation } from "../../api_client/photos/hooks";
import { shareAddress } from "../../api_client/urls";
import { DisabledReason } from "../common/DisabledReason";
import { downloadPhotoFile } from "../lightbox/downloadPhotoFile";
import { photoToGiveAway, waitingReason } from "../lightbox/editedDownloads";
import { DIALOG_SIZE } from "../modals/dialogSize";
import { ConfirmPopover } from "./ConfirmPopover";
import { isLinkExpired, linkExpiryCaption } from "./linkExpiry";
import { LinkExpirySetting } from "./LinkExpirySetting";
import { QrLinkButton } from "./QrLinkButton";
import { ShareReachNote } from "./ShareReachNote";

type Props = {
  /** The photo to share; the dialog is open while this is set. */
  photoId: string | null;
  photo?: Photo | null;
  link?: PhotoShare | null;
  onClose: () => void;
};

/**
 * The link as the dialog knows it: being made, not made, or shown. A shown link stays while it is
 * replaced and after a replace fails, since recipients can still open it; only a replace that went
 * through swaps it.
 */
type LinkState =
  | { status: "creating" }
  | { status: "failed" }
  | { status: "revoked" }
  | { status: "shown"; url: string; expiresAt: string; replace: "idle" | "running" | "failed" };

/** Create (or show) a photo's share link, with copy, replace and revoke.
 *
 * The link is shown rather than copied straight away: a clipboard write made
 * after an awaited request has lost the user's click, and Safari refuses it.
 * The copy button below writes during its own click, so it works everywhere.
 */
export function PhotoShareLinkModal({ photoId, photo, link, onClose }: Readonly<Props>) {
  const { t } = useTranslation();
  return (
    <Modal size={DIALOG_SIZE.sm} opened={!!photoId} onClose={onClose} title={t("sharing.photoLink")}>
      {/* No focus ring at open: nothing is focused until Tab */}
      <FocusTrap.InitialFocus />
      {/* One body per opening, so its link state starts over for every photo. */}
      {photoId && (
        <ShareLinkBody
          key={photoId}
          photoId={photoId}
          photo={photo?.id === photoId ? photo : undefined}
          listed={link?.url ? { url: link.url, expiresAt: link.expires_at ?? "" } : undefined}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function useLatestExpirySave(save: (expiresAt: string) => Promise<unknown>, onLinkClosed: () => void) {
  const [failed, setFailed] = useState(false);
  const wanted = useRef<string | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const request = (expiresAt: string) => {
    wanted.current = expiresAt;
    setFailed(false);
    queue.current = queue.current.then(async () => {
      if (wanted.current !== expiresAt) return;
      try {
        await save(expiresAt);
      } catch (error) {
        if (error instanceof LinkClosedError) onLinkClosed();
        else if (wanted.current === expiresAt) setFailed(true);
      }
    });
  };

  return { request, failed };
}

type BodyProps = Readonly<{
  photoId: string;
  photo?: Photo;
  listed?: { url: string; expiresAt: string };
  onClose: () => void;
}>;

function useMounted() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}

function ShareLinkBody({ photoId, photo, listed, onClose }: BodyProps) {
  const { t } = useTranslation();
  const { mutateAsync } = usePhotoShareMutation();
  const [link, setLink] = useState<LinkState>(
    listed ? { status: "shown", url: listed.url, expiresAt: listed.expiresAt, replace: "idle" } : { status: "creating" }
  );
  const requested = useRef(listed !== undefined);
  const mounted = useMounted();
  const showRevoked = () => setLink({ status: "revoked" });
  const expirySave = useLatestExpirySave(
    expiresAt => mutateAsync({ photoId, action: "enable", expiresAt: expiresAt || null }),
    showRevoked
  );

  useEffect(() => {
    // One request per opening: StrictMode runs this effect twice, and two "enable" requests for
    // a photo without a link could race to make two links.
    if (requested.current) return;
    requested.current = true;
    mutateAsync({ photoId, action: "enable" }).then(
      share =>
        setLink(
          share.url
            ? { status: "shown", url: share.url, expiresAt: share.expires_at ?? "", replace: "idle" }
            : { status: "failed" }
        ),
      () => setLink({ status: "failed" })
    );
  }, [mutateAsync, photoId]);

  const replace = async (url: string, expiresAt: string) => {
    setLink({ status: "shown", url, expiresAt, replace: "running" });
    try {
      const share = await mutateAsync({ photoId, action: "rotate" });
      setLink({
        status: "shown",
        url: share.url ?? url,
        expiresAt,
        replace: share.url ? "idle" : "failed",
      });
    } catch (error) {
      if (error instanceof LinkClosedError) showRevoked();
      else setLink({ status: "shown", url, expiresAt, replace: "failed" });
    }
  };

  const setExpiry = (state: Extract<LinkState, { status: "shown" }>, expiresAt: string) => {
    setLink({ ...state, expiresAt });
    expirySave.request(expiresAt);
  };

  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        {t("sharing.photoLinkExplanation")}
      </Text>
      {link.status === "creating" && (
        <Group justify="center">
          <Loader size="sm" />
        </Group>
      )}
      {link.status === "failed" && (
        <Text size="sm" c="red">
          {t("sharing.photoLinkFailed")}
        </Text>
      )}
      {link.status === "revoked" && <Text size="sm">{t("sharing.linkRevokedElsewhere")}</Text>}
      {link.status === "shown" && (
        <ShownLink
          url={`${shareAddress}${link.url}`}
          expiresAt={link.expiresAt}
          replace={link.replace}
          expirySaveFailed={expirySave.failed}
          photo={photo}
          onReplace={() => void replace(link.url, link.expiresAt)}
          onExpiryChange={expiresAt => setExpiry(link, expiresAt)}
          onRevoke={() =>
            void mutateAsync({ photoId, action: "disable" }).then(
              () => {
                if (mounted.current) onClose();
              },
              () => {}
            )
          }
        />
      )}
    </Stack>
  );
}

function DownloadPhotoButton({ photo }: Readonly<{ photo: Photo }>) {
  const { t } = useTranslation();
  const shown = photoToGiveAway(photo);
  const button = (
    <Button
      size="xs"
      variant="default"
      leftSection={<IconDownload size={14} />}
      onClick={() => {
        if (shown.kind === "ready") downloadPhotoFile(shown.file);
      }}
    >
      {t("sharing.reach.download")}
    </Button>
  );
  if (shown.kind === "ready") return button;
  return <DisabledReason reason={t(waitingReason(photo, shown.kind))}>{button}</DisabledReason>;
}

type ShownLinkProps = Readonly<{
  url: string;
  expiresAt: string;
  replace: "idle" | "running" | "failed";
  expirySaveFailed: boolean;
  photo?: Photo;
  onReplace: () => void;
  onExpiryChange: (expiresAt: string) => void;
  onRevoke: () => void;
}>;

function ShownLink(props: ShownLinkProps) {
  const { url, expiresAt, replace, expirySaveFailed, photo, onReplace, onExpiryChange, onRevoke } = props;
  const { t } = useTranslation();
  const expired = isLinkExpired(expiresAt);
  return (
    <>
      <Group gap="xs" wrap="nowrap">
        <TextInput readOnly value={url} style={{ flexGrow: 1 }} onFocus={e => e.currentTarget.select()} />
        <CopyButton value={url}>
          {({ copied, copy }) => (
            <Tooltip label={copied ? t("sharing.copied") : t("sharing.copyLink")} withArrow>
              <ActionIcon
                variant="subtle"
                color={copied ? "green" : "gray"}
                onClick={copy}
                aria-label={t("sharing.copyLink")}
              >
                {copied ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
              </ActionIcon>
            </Tooltip>
          )}
        </CopyButton>
        <QrLinkButton url={url} position="right-start" warning={expired ? t("sharing.qrCodeExpired") : null} />
      </Group>
      <ShareReachNote link={url} subject="photo">
        {photo && <DownloadPhotoButton photo={photo} />}
      </ShareReachNote>
      {expired && (
        <Text size="sm" c="orange">
          {t("sharing.linkExpiredHint", { expired: linkExpiryCaption(t, expiresAt) })}
        </Text>
      )}
      {replace === "failed" && (
        <Text size="sm" c="red">
          {t("sharing.rotateLinkFailed")}
        </Text>
      )}
      <LinkExpirySetting value={expiresAt} onChange={onExpiryChange} />
      {!expired && (
        <Text size="sm" c="dimmed">
          {expiresAt ? linkExpiryCaption(t, expiresAt) : t("sharing.neverExpires")}
        </Text>
      )}
      {expirySaveFailed && (
        <Text size="sm" c="red">
          {t("sharing.expirySaveFailed")}
        </Text>
      )}
      {/* Both end the link the recipients already have, for good. */}
      <Group justify="flex-end" gap="xs">
        <ConfirmPopover
          message={t("sharing.rotateLinkConfirm")}
          confirmLabel={t("sharing.rotateLink")}
          onConfirm={onReplace}
        >
          <Button variant="subtle" leftSection={<RefreshIcon size={16} />} loading={replace === "running"}>
            {t("sharing.rotateLink")}
          </Button>
        </ConfirmPopover>
        <ConfirmPopover
          message={t("sharing.revokeLinkConfirm")}
          confirmLabel={t("sharing.revokeLink")}
          color="red"
          onConfirm={onRevoke}
        >
          <Button variant="subtle" color="red">
            {t("sharing.revokeLink")}
          </Button>
        </ConfirmPopover>
      </Group>
    </>
  );
}
