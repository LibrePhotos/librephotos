import { Button, Group, Progress, Stack, Switch, Text } from "@mantine/core";
import { IconAlertTriangle, IconCheck, IconDownload } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Segmented } from "../../common/Segmented";
import classes from "./Export.module.css";
import type { PdfChoices } from "./pdfFlow";
import type { DownloadPdfModel } from "./useDownloadPdf";

function Options({ pdf }: Readonly<{ pdf: DownloadPdfModel }>) {
  const { t } = useTranslation();
  const { choices, setChoices } = pdf;
  const set = (patch: Partial<PdfChoices>) => setChoices(previous => ({ ...previous, ...patch }));
  return (
    <Stack gap="sm">
      <Text size="xs" fw={600} c="dimmed">
        {t("photoBookEditor.export.quality")}
      </Text>
      <div className={classes.segments}>
        <Segmented
          value={String(choices.dpi)}
          aria-label={t("photoBookEditor.export.quality")}
          onChange={value => set({ dpi: value === "150" ? 150 : 300 })}
          segments={[
            { value: "150", label: t("photoBookEditor.export.screen") },
            { value: "300", label: t("photoBookEditor.export.print") },
          ]}
        />
      </div>
      <Text size="xs" fw={600} c="dimmed">
        {t("photoBookEditor.export.pages")}
      </Text>
      <div className={classes.segments}>
        <Segmented<PdfChoices["pages"]>
          value={choices.pages}
          aria-label={t("photoBookEditor.export.pages")}
          onChange={value => set({ pages: value })}
          segments={[
            { value: "all", label: t("photoBookEditor.export.all") },
            { value: "spread", label: t("photoBookEditor.export.thisSpread") },
          ]}
        />
      </div>
      <Switch
        label={t("photoBookEditor.export.bleed")}
        description={t("photoBookEditor.export.bleedSize")}
        labelPosition="left"
        checked={choices.bleed}
        onChange={event => set({ bleed: event.currentTarget.checked })}
        classNames={{ body: classes.switchBody }}
      />
      {choices.bleed && (
        <Switch
          label={t("photoBookEditor.export.marks")}
          labelPosition="left"
          checked={choices.marks}
          onChange={event => set({ marks: event.currentTarget.checked })}
          classNames={{ body: classes.switchBody }}
        />
      )}
      {pdf.lowCount > 0 && (
        <div className={classes.warning}>
          <IconAlertTriangle size={18} className={classes.warningIcon} />
          <Text size="sm" className={classes.grow}>
            {t("photoBookEditor.export.tooSmall", { count: pdf.lowCount })}
          </Text>
          <Button variant="subtle" size="compact-sm" onClick={pdf.showNextLow}>
            {t("photoBookEditor.export.show")}
          </Button>
        </div>
      )}
      <Button fullWidth radius="xl" leftSection={<IconDownload size={16} />} onClick={() => void pdf.start()}>
        {t("photoBookEditor.export.download")}
      </Button>
    </Stack>
  );
}

function Running({ pdf, done, total }: Readonly<{ pdf: DownloadPdfModel; done: number; total: number }>) {
  const { t } = useTranslation();
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <Stack gap="sm" role="status" aria-live="polite">
      <Progress value={percent} size="md" radius="xl" aria-label={t("photoBookEditor.export.making")} animated />
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm" className={classes.number}>
          {t("photoBookEditor.export.progress", { done: Math.min(total, done + 1), total })}
        </Text>
        <Button variant="default" size="compact-sm" onClick={pdf.cancel}>
          {t("photoBookEditor.export.cancel")}
        </Button>
      </Group>
    </Stack>
  );
}

export function PdfCard({ pdf }: Readonly<{ pdf: DownloadPdfModel }>) {
  const { t } = useTranslation();
  const { run } = pdf;
  return (
    <div className={classes.card}>
      <Group justify="space-between" wrap="nowrap" mb="sm">
        <Text fw={700}>{t("photoBookEditor.export.download")}</Text>
        <Text size="xs" c="dimmed">
          {t("photoBookEditor.export.pageCount", { count: pdf.pageCount })}
        </Text>
      </Group>
      {run.state === "idle" && <Options pdf={pdf} />}
      {run.state === "running" && <Running pdf={pdf} done={run.done} total={run.total} />}
      {run.state === "done" && (
        <Stack gap="sm" role="status">
          <Group gap="xs" wrap="nowrap">
            <IconCheck size={18} className={classes.doneIcon} />
            <Text size="sm" truncate>
              {t("photoBookEditor.export.saved", { name: run.fileName })}
            </Text>
          </Group>
          {run.skipped > 0 && (
            <Text size="xs" c="dimmed">
              {t("photoBookEditor.export.skipped", { count: run.skipped })}
            </Text>
          )}
          {run.capped > 0 && (
            <Text size="xs" c="dimmed">
              {t("photoBookEditor.export.capped", { count: run.capped })}
            </Text>
          )}
          <Group justify="space-between" wrap="nowrap">
            <Button variant="subtle" size="compact-sm" color="gray" onClick={pdf.reset}>
              {t("photoBookEditor.export.options")}
            </Button>
            <Button
              variant="default"
              size="compact-sm"
              leftSection={<IconDownload size={14} />}
              onClick={pdf.saveAgain}
            >
              {t("photoBookEditor.export.again")}
            </Button>
          </Group>
        </Stack>
      )}
      {run.state === "cancelled" && (
        <Group justify="space-between" wrap="nowrap" role="status">
          <Text size="sm">{t("photoBookEditor.export.cancelled")}</Text>
          <Button variant="subtle" size="compact-sm" color="gray" onClick={pdf.reset}>
            {t("photoBookEditor.export.options")}
          </Button>
        </Group>
      )}
      {run.state === "failed" && (
        <Group justify="space-between" wrap="nowrap" role="alert">
          <Text size="sm">{t("photoBookEditor.export.failed")}</Text>
          <Button variant="light" size="compact-sm" onClick={() => void pdf.start()}>
            {t("photoBookEditor.export.retry")}
          </Button>
        </Group>
      )}
    </div>
  );
}
