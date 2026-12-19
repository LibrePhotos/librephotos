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
import { pictureTextSwitch, smartSearchSwitch, type PackSwitch } from "./packs";
import { useFeature } from "./state";

const CARDS = {
  smart: {
    title: "smartSearch.title",
    description: "smartSearch.description",
    downloading: "smartSearch.downloading",
    analyzing: "smartSearch.analyzing",
    offTitle: "smartSearch.offTitle",
    offBody: "smartSearch.offBody",
  },
  text: {
    title: "pictureText.title",
    description: "pictureText.description",
    downloading: "pictureText.downloading",
    analyzing: "pictureText.analyzing",
    offTitle: "pictureText.offTitle",
    offBody: "pictureText.offBody",
  },
} as const;

type CardName = keyof typeof CARDS;

const SWITCH: Record<CardName, PackSwitch> = { smart: smartSearchSwitch, text: pictureTextSwitch };

export function PackCard({ name, notify }: { name: CardName; notify(text: string, tone?: "error"): void }) {
  const t = useT();
  const { feature, turnOn, turnOff, retry, cancel } = SWITCH[name];
  const texts = CARDS[name];
  const { enabled, pack, failed } = useFeature(feature);
  const progress = useLibraryProgress();
  const [asking, setAsking] = useState(false);
  const fail = (err: unknown) => notify(errorText(err), "error");
  const total = pack?.total ?? 0;
  const unavailable = pack?.state === "unavailable";
  const downloading = enabled && pack?.state === "downloading";
  const broken = enabled && pack?.state === "failed";
  const ready = enabled && pack?.state === "ready";
  const left = progress?.[name] ?? 0;
  const off = (removeFiles: boolean) => {
    setAsking(false);
    void turnOff(removeFiles).catch(fail);
  };
  return (
    <Card title={t(texts.title)} description={t(texts.description)} testId={`${feature.id}-card`}>
      <Switch
        checked={enabled}
        disabled={unavailable || pack === null}
        onChange={on => (on ? void turnOn().catch(fail) : setAsking(true))}
        label={t(texts.title)}
        description={unavailable ? t("smartSearch.unavailable") : t("smartSearch.size", { size: formatBytes(total) })}
        testId={feature.id}
      />
      {downloading && pack && (
        <div className="smart-download" data-testid={`${name}-download`}>
          <Progress value={total > 0 ? (pack.done / total) * 100 : 0} size={6} label={t(texts.downloading)} />
          <div className="smart-row">
            <span className="section-text">{t("smartSearch.downloadedOf", { done: formatBytes(pack.done), total: formatBytes(total) })}</span>
            <Button variant="light" size="compact" leftIcon={IconPlayerStop} onClick={() => void cancel().catch(fail)}>
              {t("smartSearch.cancel")}
            </Button>
          </div>
        </div>
      )}
      {enabled && !downloading && !ready && pack?.state === "absent" && (
        <div className="smart-row">
          <span className="section-text">{t("smartSearch.paused", { done: formatBytes(pack.done), total: formatBytes(total) })}</span>
          <Button variant="light" size="compact" leftIcon={IconRefresh} onClick={() => void retry().catch(fail)}>
            {t("smartSearch.resume")}
          </Button>
        </div>
      )}
      {(broken || (ready && failed !== null)) && (
        <div className="smart-row" role="alert" data-testid={`${name}-failed`}>
          <span className="section-text">{pack?.error ?? failed}</span>
          {!pack?.needsRestart && (
            <Button variant="light" size="compact" leftIcon={IconRefresh} onClick={() => void retry().catch(fail)}>
              {t("lightbox.original.retry")}
            </Button>
          )}
        </div>
      )}
      {ready && failed === null && (
        <p className="section-text smart-row" data-testid={`${name}-ready`}>
          {left > 0 ? t(texts.analyzing, { count: left }) : t("smartSearch.ready")}
        </p>
      )}
      {asking && (
        <Modal
          title={t(texts.offTitle)}
          onClose={() => setAsking(false)}
          actions={
            <>
              <Button variant="default" onClick={() => off(false)} data-testid={`${name}-keep`}>
                {t("smartSearch.keep")}
              </Button>
              <Button variant="danger" leftIcon={IconTrash} onClick={() => off(true)} data-testid={`${name}-delete`}>
                {t("smartSearch.delete")}
              </Button>
            </>
          }
        >
          <p className="section-text">{t(texts.offBody, { size: formatBytes(total) })}</p>
        </Modal>
      )}
    </Card>
  );
}
