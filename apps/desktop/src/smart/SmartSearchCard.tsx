import { IconPlayerStop, IconRefresh, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { useT } from "../i18n";
import { errorText } from "../lib/infoCache";
import { formatBytes } from "../lib/format";
import { useLibraryProgress } from "../library/hooks";
import { Button } from "../ui/Button";
import { Card, Progress } from "../ui/Display";
import { Modal } from "../ui/Modal";
import { Switch } from "../ui/Toggles";
import { cancelSmartDownload, retrySmartSearch, turnSmartSearchOff, turnSmartSearchOn } from "./packs";
import { useSmartState } from "./state";

export function SmartSearchCard({ notify }: { notify(text: string, tone?: "error"): void }) {
  const t = useT();
  const { enabled, pack, failed } = useSmartState();
  const progress = useLibraryProgress();
  const [asking, setAsking] = useState(false);
  const fail = (err: unknown) => notify(errorText(err), "error");
  const total = pack?.total ?? 0;
  const unavailable = pack?.state === "unavailable";
  const downloading = enabled && pack?.state === "downloading";
  const broken = enabled && pack?.state === "failed";
  const ready = enabled && pack?.state === "ready";
  const left = progress?.smart ?? 0;
  const off = (removeFiles: boolean) => {
    setAsking(false);
    void turnSmartSearchOff(removeFiles).catch(fail);
  };
  return (
    <Card title={t("smartSearch.title")} description={t("smartSearch.description")} testId="smart-search-card">
      <Switch
        checked={enabled}
        disabled={unavailable || pack === null}
        onChange={on => (on ? void turnSmartSearchOn().catch(fail) : setAsking(true))}
        label={t("smartSearch.switch")}
        description={unavailable ? t("smartSearch.unavailable") : t("smartSearch.size", { size: formatBytes(total) })}
        testId="smart-search"
      />
      {downloading && pack && (
        <div className="smart-download" data-testid="smart-download">
          <Progress value={total > 0 ? (pack.done / total) * 100 : 0} size={6} label={t("smartSearch.downloading")} />
          <div className="smart-row">
            <span className="section-text">{t("smartSearch.downloadedOf", { done: formatBytes(pack.done), total: formatBytes(total) })}</span>
            <Button variant="light" size="compact" leftIcon={IconPlayerStop} onClick={() => void cancelSmartDownload().catch(fail)}>
              {t("smartSearch.cancel")}
            </Button>
          </div>
        </div>
      )}
      {enabled && !downloading && !ready && pack?.state === "absent" && (
        <div className="smart-row">
          <span className="section-text">{t("smartSearch.paused", { done: formatBytes(pack.done), total: formatBytes(total) })}</span>
          <Button variant="light" size="compact" leftIcon={IconRefresh} onClick={() => void retrySmartSearch().catch(fail)}>
            {t("smartSearch.resume")}
          </Button>
        </div>
      )}
      {(broken || (ready && failed !== null)) && (
        <div className="smart-row" role="alert" data-testid="smart-failed">
          <span className="section-text">{pack?.error ?? failed}</span>
          {!pack?.needsRestart && (
            <Button variant="light" size="compact" leftIcon={IconRefresh} onClick={() => void retrySmartSearch().catch(fail)}>
              {t("lightbox.original.retry")}
            </Button>
          )}
        </div>
      )}
      {ready && failed === null && (
        <p className="section-text smart-row" data-testid="smart-ready">
          {left > 0 ? t("smartSearch.analyzing", { count: left }) : t("smartSearch.ready")}
        </p>
      )}
      {asking && (
        <Modal
          title={t("smartSearch.offTitle")}
          onClose={() => setAsking(false)}
          actions={
            <>
              <Button variant="default" onClick={() => off(false)} data-testid="smart-keep">
                {t("smartSearch.keep")}
              </Button>
              <Button variant="danger" leftIcon={IconTrash} onClick={() => off(true)} data-testid="smart-delete">
                {t("smartSearch.delete")}
              </Button>
            </>
          }
        >
          <p className="section-text">{t("smartSearch.offBody", { size: formatBytes(total) })}</p>
        </Modal>
      )}
    </Card>
  );
}
