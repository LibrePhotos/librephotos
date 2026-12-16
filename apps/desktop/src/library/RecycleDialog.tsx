import { IconAlertTriangle } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { useT } from "../i18n";
import { withoutRecycleBin } from "../ipc";
import { TRASH_KEY } from "../platform";
import { Button } from "../ui/Button";
import { Alert } from "../ui/Display";
import { Modal } from "../ui/Modal";

export function RecycleDialog({
  paths,
  title,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  paths: readonly string[];
  title: string;
  confirmLabel: string;
  onConfirm(): void;
  onClose(): void;
}) {
  const t = useT();
  const [permanent, setPermanent] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    withoutRecycleBin(paths).then(
      found => live && setPermanent(found.length),
      () => live && setPermanent(paths.length),
    );
    return () => {
      live = false;
    };
  }, [paths]);
  const trash = t(TRASH_KEY);
  return (
    <Modal
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button variant="default" onClick={onClose} autoFocus>
            {t("cancel")}
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={permanent === null} data-testid="recycle-confirm">
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="section-text">{t("trashView.recycleExplanation", { count: paths.length, trash })}</p>
      {permanent !== null && permanent > 0 && (
        <Alert tone="red" icon={IconAlertTriangle} title={t("trashView.noRecycleBinTitle", { trash })}>
          {t("trashView.noRecycleBin", { count: permanent, trash })} {t("confirmdialog.cannotbeundone")}
        </Alert>
      )}
    </Modal>
  );
}
