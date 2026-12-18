import { Button, Popover } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconDownload } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BottomSheet } from "../../common/BottomSheet";
import { keepEscape } from "../toolbar/keepEscape";
import classes from "./Export.module.css";
import { PdfCard } from "./PdfCard";
import { useDownloadPdf, type DownloadPdfModel } from "./useDownloadPdf";

function useButtonText(pdf: DownloadPdfModel, compact: boolean): string {
  const { t } = useTranslation();
  if (pdf.run.state === "running") {
    const percent = pdf.run.total === 0 ? 0 : Math.round((pdf.run.done / pdf.run.total) * 100);
    return t("photoBookEditor.export.percent", { percent });
  }
  return compact ? t("photoBookEditor.export.pdf") : t("photoBookEditor.export.download");
}

export function DownloadPdf({ compact = false }: Readonly<{ compact?: boolean }>): ReactNode {
  const { t } = useTranslation();
  const pdf = useDownloadPdf();
  const [opened, { toggle, close }] = useDisclosure(false);
  const text = useButtonText(pdf, compact);
  const button = (
    <Button
      radius="xl"
      size="sm"
      leftSection={<IconDownload size={16} />}
      onClick={toggle}
      aria-expanded={opened}
      className={classes.button}
    >
      {text}
    </Button>
  );
  if (compact) {
    return (
      <>
        {button}
        <BottomSheet opened={opened} onClose={close} label={t("photoBookEditor.export.download")} zIndex={500}>
          <div className={classes.sheet}>
            <PdfCard pdf={pdf} />
          </div>
        </BottomSheet>
      </>
    );
  }
  return (
    <Popover
      trapFocus
      opened={opened}
      onChange={open => (open ? undefined : close())}
      position="bottom-end"
      width={340}
      shadow="lg"
      radius="md"
    >
      <Popover.Target>{button}</Popover.Target>
      <Popover.Dropdown onKeyDown={keepEscape}>
        <PdfCard pdf={pdf} />
      </Popover.Dropdown>
    </Popover>
  );
}
