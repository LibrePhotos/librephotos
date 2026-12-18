import { Button, Group, Modal, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { MovieLeaveGuard } from "../persistence/useMovieLeaveGuard";

export function LeaveModal({ guard }: Readonly<{ guard: MovieLeaveGuard }>) {
  const { t } = useTranslation();
  return (
    <Modal
      opened={guard.asking}
      onClose={guard.stay}
      withinPortal={false}
      centered
      title={t("movieEditor.leave.title")}
      zIndex={500}
    >
      <Text size="sm">{t("movieEditor.leave.text")}</Text>
      <Group justify="flex-end" mt="lg" gap="xs">
        <Button variant="subtle" color="gray" onClick={guard.leave}>
          {t("movieEditor.leave.leave")}
        </Button>
        <Button onClick={guard.stay} data-autofocus>
          {t("movieEditor.leave.stay")}
        </Button>
      </Group>
    </Modal>
  );
}
