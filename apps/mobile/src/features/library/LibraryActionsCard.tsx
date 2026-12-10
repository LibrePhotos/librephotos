import { useState } from "react";
import { useTranslation } from "react-i18next";
import { endpoints, useApiClient, type ApiClient, type JobTriggerResponse } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";
import { ActionRow, LibraryCard } from "./parts";

type LibraryAction = {
  key: "events" | "eventTitles" | "trainFaces" | "rescanFaces";
  start: (client: ApiClient) => Promise<JobTriggerResponse>;
};

const ACTIONS: readonly LibraryAction[] = [
  { key: "events", start: (client) => endpoints.generateEventAlbums(client) },
  { key: "eventTitles", start: (client) => endpoints.regenerateEventAlbumTitles(client) },
  { key: "trainFaces", start: (client) => endpoints.trainFaces(client) },
  { key: "rescanFaces", start: (client) => endpoints.scanFaces(client) },
];

export function LibraryActionsCard({ blockedReason, onStarted }: { blockedReason: string | null; onStarted: () => void }) {
  const { t } = useTranslation();
  const client = useApiClient();
  const pushToast = useToastStore((s) => s.push);
  const [starting, setStarting] = useState<LibraryAction["key"] | null>(null);

  const run = async (action: LibraryAction) => {
    setStarting(action.key);
    try {
      const result = await action.start(client);
      pushToast({ level: "info", message: result.already_running ? t("common.jobAlreadyRunning") : t("libraryScreen.started") });
      onStarted();
    } catch {
      pushToast({ level: "error", message: t("libraryScreen.startError") });
    } finally {
      setStarting(null);
    }
  };

  return (
    <LibraryCard title={t("libraryScreen.actionsTitle")} testID="library-actions">
      {ACTIONS.map((action) => (
        <ActionRow
          key={action.key}
          testID={`library-action-${action.key}`}
          title={t(`libraryScreen.action.${action.key}.title`)}
          description={t(`libraryScreen.action.${action.key}.description`)}
          label={t(`libraryScreen.action.${action.key}.button`)}
          disabled={blockedReason !== null}
          busy={starting === action.key}
          onPress={() => void run(action)}
        />
      ))}
    </LibraryCard>
  );
}
