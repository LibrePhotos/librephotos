import { useDisclosure } from "@mantine/hooks";
import { useState } from "react";
import { useErrorReportsQuery, useSendAllErrorReportsMutation } from "../../api_client/errorReports";
import { useSaveSiteSettings } from "../settings/useSaveSiteSettings";
import type { ErrorReportingMode, SendingMode } from "./errorReportingMode";
import { useSendAllToast } from "./useSendAllToast";

export function useErrorReportingChoice({
  current,
  enabled = true,
}: Readonly<{ current: ErrorReportingMode; enabled?: boolean }>) {
  const { data: reports = [] } = useErrorReportsQuery({ enabled });
  const save = useSaveSiteSettings();
  const sendAll = useSendAllErrorReportsMutation();
  const sendAllToast = useSendAllToast();
  const [pending, setPending] = useState<SendingMode | null>(null);
  const [saving, setSaving] = useState(false);
  const [opened, { open, close }] = useDisclosure(false);
  const unsent = reports.filter(report => report.sent_at === null);

  const choose = (next: ErrorReportingMode) => {
    if (next === "off" || current !== "off" || unsent.length === 0) {
      save({ error_reporting: next });
      return;
    }
    setPending(next);
    open();
  };
  const answer = (sendSaved: boolean) => {
    if (pending === null || saving) return;
    setSaving(true);
    save(
      { error_reporting: pending },
      () => {
        setSaving(false);
        if (sendSaved) sendAll.mutate(undefined, sendAllToast);
        close();
      },
      () => setSaving(false)
    );
  };

  return {
    choose,
    unsent,
    optIn: { opened, onClose: close, destination: pending ?? "maintainers", reports: unsent, onChoose: answer, saving },
  };
}
