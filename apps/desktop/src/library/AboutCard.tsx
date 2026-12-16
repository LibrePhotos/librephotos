import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { IconCode, IconLicense, IconShieldLock } from "@tabler/icons-react";
import { inTauri, openExternal } from "../ipc";
import { useT } from "../i18n";
import { errorText } from "../lib/infoCache";
import { Button } from "../ui/Button";
import { Card } from "../ui/Display";
import { Modal } from "../ui/Modal";
import "./Pages.css";

export const NOTICES_URL = "/THIRD-PARTY-NOTICES.txt";
export const SOURCE_URL = "https://github.com/LibrePhotos/librephotos";
export const PRIVACY_URL = "https://docs.librephotos.com/docs/user-guide/desktop/privacy";

function useAppVersion(): string | null {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    if (!inTauri) return;
    let live = true;
    getVersion().then(
      v => live && setVersion(v),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return version;
}

function NoticesModal({ onClose }: { onClose(): void }) {
  const t = useT();
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch(NOTICES_URL)
      .then(r => (r.ok ? r.text() : Promise.reject(new Error(t("errors.http", { status: String(r.status) })))))
      .then(
        notices => live && setText(notices),
        (err: unknown) => live && setError(errorText(err)),
      );
    return () => {
      live = false;
    };
  }, []);
  return (
    <Modal
      title={t("about.licences")}
      width={760}
      onClose={onClose}
      actions={
        <Button variant="filled" onClick={onClose}>
          {t("close")}
        </Button>
      }
    >
      {error ? (
        <p className="section-text">{t("about.licencesFailed", { error })}</p>
      ) : (
        <pre className="notices-text" data-testid="notices-text">
          {text ?? t("loading")}
        </pre>
      )}
    </Modal>
  );
}

export function AboutCard() {
  const t = useT();
  const version = useAppVersion();
  const [showNotices, setShowNotices] = useState(false);
  return (
    <Card
      title={t("about.title")}
      description={version ? t("about.descriptionVersion", { version }) : t("about.description")}
      testId="about-card"
    >
      <p className="section-text">{t("about.notice")}</p>
      <div className="row-actions about-actions">
        <Button variant="light" size="compact" leftIcon={IconLicense} onClick={() => setShowNotices(true)} data-testid="open-notices">
          {t("about.licences")}
        </Button>
        <Button variant="subtle" size="compact" leftIcon={IconCode} onClick={() => void openExternal(SOURCE_URL)}>
          {t("about.source")}
        </Button>
        <Button variant="subtle" size="compact" leftIcon={IconShieldLock} onClick={() => void openExternal(PRIVACY_URL)}>
          {t("about.privacy")}
        </Button>
      </div>
      {showNotices && <NoticesModal onClose={() => setShowNotices(false)} />}
    </Card>
  );
}
