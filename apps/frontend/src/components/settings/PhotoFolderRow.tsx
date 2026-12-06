import type { User } from "@librephotos/api-client";
import { Button, Group, Input, Text } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import React from "react";
import { useTranslation } from "react-i18next";
import { useUpdateUserScanDirectoryMutation } from "../../api_client/user/hooks";
import { notification } from "../../service/notifications";
import { reportUserSaveError } from "../../util/apiErrors";
import { ConfirmModal } from "../modals/ConfirmModal";
import { PhotoFolderModal } from "../setup/PhotoFolderModal";
import classes from "./PhotoFolderRow.module.css";

type Props = Readonly<{ user: Pick<User, "id" | "scan_directory"> }>;

export function PhotoFolderRow({ user }: Props) {
  const { t } = useTranslation();
  const [choosing, { open: openChoice, close: closeChoice }] = useDisclosure(false);
  const [removing, { open: openRemoval, close: closeRemoval }] = useDisclosure(false);
  const { mutate: saveFolder, isPending } = useUpdateUserScanDirectoryMutation({ reportsErrors: true });
  const folder = user.scan_directory ?? "";

  const remove = () =>
    saveFolder(
      { id: user.id, scan_directory: "" },
      {
        onSuccess: () => {
          closeRemoval();
          notification.success(t("usersettings.account.folderremoved"));
        },
        onError: error => {
          closeRemoval();
          reportUserSaveError(error);
        },
      }
    );

  return (
    <Input.Wrapper
      label={t("directorypicker.photofolder")}
      description={t("usersettings.account.folderhint")}
      labelElement="div"
    >
      <Text size="sm" mt="xs" className={classes.path}>
        {folder || t("usersettings.account.nofolder")}
      </Text>
      <Group gap="xs" mt="xs">
        <Button variant="default" size="xs" onClick={openChoice}>
          {folder ? t("usersettings.account.otherfolder") : t("usersettings.account.choosefolder")}
        </Button>
        {folder ? (
          <Button variant="subtle" color="gray" size="xs" onClick={openRemoval}>
            {t("usersettings.account.removefolder")}
          </Button>
        ) : null}
      </Group>
      <PhotoFolderModal opened={choosing} onClose={closeChoice} isReplacing={folder !== ""} />
      <ConfirmModal
        opened={removing}
        onClose={closeRemoval}
        onConfirm={remove}
        title={t("usersettings.account.removetitle")}
        message={t("usersettings.account.removemessage")}
        confirmLabel={t("usersettings.account.removeconfirm")}
        confirmColor="brand"
        loading={isPending}
      />
    </Input.Wrapper>
  );
}
