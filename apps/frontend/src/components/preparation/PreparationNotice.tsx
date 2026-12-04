import { Alert, Button, Group, Text } from "@mantine/core";
import { IconHourglass } from "@tabler/icons-react";
import React from "react";
import type { PendingSearch } from "./useSearchPreparation";

export function PreparationNotice({ title, description, action }: PendingSearch) {
  return (
    <Alert variant="light" icon={<IconHourglass />} title={<span role="status">{title}</span>} role="group" my="xs">
      <Group justify="space-between" gap="sm">
        <Text size="sm">{description}</Text>
        {action ? (
          <Button size="xs" variant="light" onClick={action.onAction} loading={action.actionLoading}>
            {action.actionLabel}
          </Button>
        ) : null}
      </Group>
    </Alert>
  );
}
