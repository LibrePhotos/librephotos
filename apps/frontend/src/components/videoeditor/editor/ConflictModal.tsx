import { Button, Group, Modal, Text } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useEditor } from "./EditorContext";

export function ConflictModal() {
  const { t } = useTranslation();
  const editor = useEditor();
  const [reloading, setReloading] = useState(false);
  const conflict = editor.save.state.conflict;
  return (
    <Modal
      opened={conflict !== null}
      onClose={() => undefined}
      withCloseButton={false}
      closeOnClickOutside={false}
      closeOnEscape={false}
      centered
      withinPortal={false}
      title={t("movieEditor.conflict.title")}
      zIndex={500}
    >
      <Text size="sm">{t("movieEditor.conflict.message")}</Text>
      <Group justify="flex-end" mt="lg">
        <Button
          variant="default"
          loading={reloading}
          onClick={() => {
            setReloading(true);
            void editor.reloadFromServer().finally(() => setReloading(false));
          }}
        >
          {t("movieEditor.conflict.reload")}
        </Button>
        <Button disabled={conflict?.stored === null} onClick={editor.save.autosave.replace}>
          {t("editor.editedElsewhere.confirm")}
        </Button>
      </Group>
    </Modal>
  );
}
