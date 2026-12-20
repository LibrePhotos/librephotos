import type { ListUser } from "@librephotos/api-client";
import { Group, Select, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { UserAvatar, userDisplayName } from "../common/UserAvatar";

type Props = Readonly<{
  users: readonly ListUser[];
  value: string;
  error: React.ReactNode;
  onChange: (userId: string) => void;
}>;

export function UserSelect({ users, value, error, onChange }: Props) {
  const { t } = useTranslation();
  const userOf = (id: string) => users.find(user => String(user.id) === id);
  const picked = userOf(value);
  return (
    <Select
      label={t("librarySharing.with")}
      placeholder={t("librarySharing.searchUsers")}
      data={users.map(user => ({ value: String(user.id), label: userDisplayName(user) }))}
      leftSection={picked && <UserAvatar user={picked} size={22} />}
      renderOption={({ option }) => (
        <Group gap="xs" wrap="nowrap">
          <UserAvatar user={userOf(option.value)} size={24} />
          <Text size="sm" truncate>
            {option.label}
          </Text>
        </Group>
      )}
      searchable
      comboboxProps={{ floatingStrategy: "fixed" }}
      allowDeselect={false}
      nothingFoundMessage={t("nameSharing.noUserFound")}
      value={value || null}
      error={error}
      onChange={next => onChange(next ?? "")}
    />
  );
}
