import { Alert, Button, Space, Text, Title } from "@mantine/core";
import type { UseFormReturnType } from "@mantine/form";
import { IconInfoCircle } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { LibraryFolderList } from "../libraryfolders/LibraryFolderList";
import { DirectoryPicker } from "../setup/DirectoryPicker";
import { uploadLocation } from "../setup/uploadLocation";
import type { UserEditValues } from "./ModalUserEdit.schema";
import { ScanDirectoryChangeNotice } from "./ScanDirectoryChangeNotice";
import classes from "./UserFoldersSection.module.css";
import type { ScanDirectoryChange } from "./useScanDirectoryChange";

type Props = Readonly<{
  form: UseFormReturnType<UserEditValues>;
  /** The upload folder only matters while uploads are allowed on this server. */
  uploadsAllowed: boolean;
  savedScanDirectory: string | undefined;
  savedUploadDirectory: string | undefined;
  isPathValid: boolean;
  isUploadPathValid: boolean;
  onPathValidity: (valid: boolean) => void;
  onUploadPathValidity: (valid: boolean) => void;
  change: ScanDirectoryChange;
  /** The edited user, with a saved scan directory: their further library folders are listed (#123). */
  libraryOwner?: Readonly<{ id: number; username: string }>;
  onFolderDialogChange?: (opened: boolean) => void;
}>;

/** The user dialog's library folders: the scan directory, what a change does (#2036), the upload folder. */
export function UserFoldersSection(props: Props) {
  const { form, uploadsAllowed, change } = props;
  const { t } = useTranslation();
  const username = form.values.username || "…";
  // Null without a scan directory: the backend refuses uploads then.
  const webUploadLocation = uploadLocation(form.values.scan_directory, form.values.upload_directory);
  const showLocation = props.isPathValid && props.isUploadPathValid && webUploadLocation;

  return (
    <>
      <Title order={5}>{t("modalscandirectoryedit.title", { username })}</Title>
      <Text size="sm" c="dimmed">
        {t("modalscandirectoryedit.text", { username })}
      </Text>
      <Space h="md" />
      <DirectoryPicker
        value={form.values.scan_directory}
        onChange={next => form.setFieldValue("scan_directory", next)}
        onValidityChange={props.onPathValidity}
        savedValue={props.savedScanDirectory}
        placeholder={t("modalscandirectoryedit.nofolder")}
        label={
          <Text fw="bold" span>
            {t("directorypicker.photofolder")}
          </Text>
        }
        description={
          <Text size="sm" c="dimmed" mt="xs">
            {t("directorypicker.description")}
          </Text>
        }
      />
      {props.savedScanDirectory && form.values.scan_directory === props.savedScanDirectory ? (
        <Button
          variant="subtle"
          color="gray"
          size="compact-sm"
          mt="xs"
          onClick={() => form.setFieldValue("scan_directory", "")}
        >
          {t("usersettings.account.removefolder")}
        </Button>
      ) : null}
      {props.savedScanDirectory && !form.values.scan_directory ? (
        <Alert variant="light" mt="sm" icon={<IconInfoCircle size={18} />}>
          <Text size="sm">{t("modalscandirectoryedit.removed", { username })}</Text>
        </Alert>
      ) : null}
      {change.changed && !change.countFailed && (
        <ScanDirectoryChangeNotice
          username={username}
          outsideCount={change.outsideCount}
          choice={form.values.photos_outside}
          onChoiceChange={choice => form.setFieldValue("photos_outside", choice)}
        />
      )}
      {props.libraryOwner && (
        <>
          <Space h="md" />
          <Text fw="bold" size="sm">
            {t("libraryfolders.dialogheader")}
          </Text>
          <Text size="sm" c="dimmed" mb="xs">
            {t("libraryfolders.dialoghint")}
          </Text>
          <LibraryFolderList
            owner={props.libraryOwner.id}
            userId={props.libraryOwner.id}
            username={props.libraryOwner.username}
            canManage
            onDialogChange={props.onFolderDialogChange}
          />
        </>
      )}
      {uploadsAllowed && (
        <>
          <Space h="md" />
          <DirectoryPicker
            name="upload_directory"
            value={form.values.upload_directory}
            onChange={next => form.setFieldValue("upload_directory", next)}
            onValidityChange={props.onUploadPathValidity}
            savedValue={props.savedUploadDirectory}
            placeholder={t("modalscandirectoryedit.uploadfolderdefault")}
            label={
              <Text fw="bold" span>
                {t("modalscandirectoryedit.uploadfolder")}
              </Text>
            }
            // Under the upload folder input, the one that changes it, rather than
            // two fields up; a missing folder would make the announced location wrong.
            hint={
              showLocation ? (
                <Text size="sm" c="dimmed" mt={4} className={classes.location}>
                  {t("modalscandirectoryedit.uploadlocation", { path: webUploadLocation })}
                </Text>
              ) : undefined
            }
            description={
              <Text size="sm" c="dimmed" mt="xs">
                {t("modalscandirectoryedit.uploadfolderexplanation")}
              </Text>
            }
          />
        </>
      )}
    </>
  );
}
