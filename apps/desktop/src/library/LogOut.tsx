import { IconLogout } from "@tabler/icons-react";
import { useState } from "react";
import { useT } from "../i18n";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { unfinishedUploads } from "./account";
import { serverDisconnect, type ServerStatus } from "./api";

export function useLogOut(status: Pick<ServerStatus, "uploads" | "counts">, onDone: () => void) {
  const t = useT();
  const [asking, setAsking] = useState(0);
  const logOut = () => {
    setAsking(0);
    void serverDisconnect().then(onDone);
  };
  const request = () => {
    const unfinished = unfinishedUploads(status);
    if (unfinished > 0) setAsking(unfinished);
    else logOut();
  };
  const dialog =
    asking > 0 ? (
      <Modal
        title={t("upload.logout.title")}
        onClose={() => setAsking(0)}
        actions={
          <>
            <Button onClick={() => setAsking(0)}>{t("upload.logout.keep")}</Button>
            <Button variant="danger" leftIcon={IconLogout} onClick={logOut}>
              {t("upload.logout.confirm")}
            </Button>
          </>
        }
      >
        {t("upload.logout.text", { count: asking })}
      </Modal>
    ) : null;
  return { request, dialog };
}
