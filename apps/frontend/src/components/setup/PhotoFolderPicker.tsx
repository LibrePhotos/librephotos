import { Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { DirectoryPicker } from "./DirectoryPicker";
import { useSetupGoal } from "./setupGoal";
import { useInstallation } from "./useInstallation";
import type { PhotoFolder } from "./usePhotoFolder";

export function PhotoFolderPicker({ photoFolder }: Readonly<{ photoFolder: PhotoFolder }>) {
  const { t } = useTranslation();
  const [goal] = useSetupGoal();
  const { kind, isThisComputer } = useInstallation();
  return (
    <div>
      <DirectoryPicker
        value={photoFolder.folder}
        onChange={photoFolder.choose}
        onValidityChange={photoFolder.setIsValid}
        placeholder={t("directorypicker.placeholder")}
        label={t("directorypicker.photofolder")}
        description={
          <Text size="sm" c="dimmed" mt="xs">
            {t("directorypicker.description")}
          </Text>
        }
      />
      {goal === "family" ? (
        <Text size="sm" c="dimmed" mt="xs">
          {t("setup.folder_family")}
        </Text>
      ) : null}
      {kind === "macos" && isThisComputer ? (
        <Text size="sm" c="dimmed" mt="xs">
          {t("setup.folder_mac")}
        </Text>
      ) : null}
    </div>
  );
}
