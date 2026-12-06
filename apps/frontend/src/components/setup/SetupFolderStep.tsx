import { Button, Stack, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks";
import { ErrorState } from "../common/ErrorState";
import { useListFailure } from "../common/useListFailure";
import { PhotoFolderPicker } from "./PhotoFolderPicker";
import { usePhotoFolder } from "./usePhotoFolder";

type Props = Readonly<{
  onReading: () => void;
  onWithoutFolder: () => void;
  isSaving: boolean;
}>;

export function SetupFolderStep({ onReading, onWithoutFolder, isSaving }: Props) {
  const { t } = useTranslation();
  const userQuery = useCurrentUserSelfDetailsQuery();
  const userFailure = useListFailure(userQuery);
  const photoFolder = usePhotoFolder(onReading);
  const savedFolder = userQuery.data?.scan_directory;
  const goOnWithoutFolder = () =>
    void userQuery.refetch().then(({ data, isSuccess }) => {
      if (isSuccess && !data.scan_directory) onWithoutFolder();
    });
  const isBusy = photoFolder.isBusy || isSaving;

  if (userFailure) return <ErrorState failure={userFailure} compact />;

  return (
    <Stack gap="md">
      <PhotoFolderPicker photoFolder={photoFolder} />
      {photoFolder.folder || savedFolder ? (
        <Button fullWidth onClick={photoFolder.save} disabled={!photoFolder.canSave} loading={isBusy}>
          {t("continue")}
        </Button>
      ) : (
        <>
          <Text size="sm" c="dimmed">
            {t("setup.folder_later")}
          </Text>
          <Button fullWidth variant="light" onClick={goOnWithoutFolder} disabled={!userQuery.data} loading={isBusy}>
            {t("setup.folder_without")}
          </Button>
        </>
      )}
    </Stack>
  );
}
