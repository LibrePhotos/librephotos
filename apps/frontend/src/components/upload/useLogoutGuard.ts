import { useDisclosure } from "@mantine/hooks";
import type { UploadStatus } from "./uploadQueueState";
import { isRunning, uploadQueueStore, useQueueState, type QueueStore } from "./uploadQueueStore";

const UNFINISHED: ReadonlySet<UploadStatus> = new Set(["pending", "hashing", "uploading"]);

export function useLogoutGuard(logout: () => void, store: QueueStore = uploadQueueStore) {
  const queue = useQueueState(store);
  const [opened, { open, close }] = useDisclosure(false);

  const requestLogout = () => {
    if (isRunning(store.get())) open();
    else logout();
  };

  const onConfirm = () => {
    close();
    store.dispatch({ type: "cancel" });
    logout();
  };

  const unfinished = queue.items.filter(item => UNFINISHED.has(item.status)).length;
  return { requestLogout, modalProps: { opened, onClose: close, onConfirm, unfinished } };
}
