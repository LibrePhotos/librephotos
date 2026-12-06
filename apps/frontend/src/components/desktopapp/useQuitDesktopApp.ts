import { ApiError, type User } from "@librephotos/api-client";
import { useDisclosure } from "@mantine/hooks";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDesktopAppQuery, useQuitDesktopAppMutation } from "../../api_client/server";
import { notification } from "../../service/notifications";
import { isRunning, uploadQueueStore } from "../upload/uploadQueueStore";
import type { QuitReason } from "./QuitDesktopAppModal";

const isWorking = (error: Error) => error instanceof ApiError && error.serverCode === "job_running";

export function useQuitDesktopApp(user: Pick<User, "is_superuser"> | undefined) {
  const { t } = useTranslation();
  const mayQuit = user?.is_superuser === true;
  const { data } = useDesktopAppQuery({ enabled: mayQuit });
  const { mutate, isPending } = useQuitDesktopAppMutation({ reportsErrors: true });
  const [opened, { open, close }] = useDisclosure(false);
  const [reason, setReason] = useState<QuitReason>("working");

  const ask = (why: QuitReason) => {
    setReason(why);
    open();
  };
  const quit = (force: boolean) =>
    mutate(force, {
      onSuccess: close,
      onError: error => {
        if (isWorking(error)) {
          ask("working");
        } else {
          notification.error(t("desktopapp.failed"));
        }
      },
    });

  return {
    canQuit: mayQuit && data?.available === true,
    requestQuit: () => (isRunning(uploadQueueStore.get()) ? ask("uploading") : quit(false)),
    modalProps: {
      opened,
      onClose: close,
      onConfirm: () => {
        uploadQueueStore.dispatch({ type: "cancel" });
        quit(true);
      },
      quitting: isPending,
      reason,
    },
  };
}
