import { IconLogout } from "@tabler/icons-react";
import { useState } from "react";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { unfinishedUploads } from "./account";
import { serverDisconnect, type ServerStatus } from "./api";


export function useLogOut(status: Pick<ServerStatus, "uploads" | "counts">, onDone: () => void) {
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
        title="Log out while uploading?"
        onClose={() => setAsking(0)}
        actions={
          <>
            <Button onClick={() => setAsking(0)}>Keep uploading</Button>
            <Button variant="danger" leftIcon={IconLogout} onClick={logOut}>
              Stop and log out
            </Button>
          </>
        }
      >
        Logging out stops the upload. {asking.toLocaleString()} {asking === 1 ? "file has" : "files have"} not been
        uploaded yet. Files that finished stay in your library.
      </Modal>
    ) : null;
  return { request, dialog };
}
