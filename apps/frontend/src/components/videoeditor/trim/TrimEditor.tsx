import { usePhotoTrimQuery, type Photo } from "@librephotos/api-client";
import { ActionIcon, Button, Center, Modal, Stack, Tooltip } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { IconArrowLeft } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "../../common/ErrorState";
import { FeatureBoundary, FeatureFallback } from "../../common/FeatureBoundary";
import { PageLoader } from "../../common/PageLoader";
import { TOOLBAR_BUTTON, TOOLBAR_ICON_SIZE } from "../../lightbox/LightboxToolbarButton";
import { ViewerDarkScope } from "../../lightbox/ViewerDarkScope";
import classes from "./TrimEditor.module.css";
import { TrimWorkspace } from "./TrimWorkspace";
import { useTrimEditorMark } from "./useTrimEditorMark";

export type TrimEditorProps = Readonly<{ photo: Photo; onClose: () => void }>;

export function TrimEditor({ photo, onClose }: TrimEditorProps) {
  useTrimEditorMark();
  return (
    <Modal.Root opened onClose={() => {}} fullScreen closeOnEscape={false}>
      <Modal.Overlay color="black" backgroundOpacity={1} />
      <Modal.Content bg="transparent">
        <Modal.Body p={0} data-autofocus tabIndex={-1} className={classes.body}>
          <ViewerDarkScope className={classes.scope}>
            <FeatureBoundary
              name="trimEditor"
              fallback={({ reset }) => (
                <TrimFrame onClose={onClose}>
                  <FeatureFallback reset={reset} />
                </TrimFrame>
              )}
            >
              <TrimLoader photo={photo} onClose={onClose} />
            </FeatureBoundary>
          </ViewerDarkScope>
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
}

function TrimLoader({ photo, onClose }: TrimEditorProps) {
  const { t } = useTranslation();
  const query = usePhotoTrimQuery(photo.id);
  const trim = query.isFetchedAfterMount ? query.data : undefined;
  const duration = trim?.duration ?? null;
  if (trim && duration !== null && duration > 0) {
    return <TrimWorkspace photo={photo} trim={trim} duration={duration} onClose={onClose} />;
  }
  const failed = query.isError || (trim !== undefined && !(duration !== null && duration > 0));
  return (
    <TrimFrame onClose={onClose}>
      {failed ? (
        <Stack align="center" gap="xs">
          <ErrorState failure={{ onRetry: () => void query.refetch(), retrying: query.isFetching }} />
          <Button variant="subtle" color="gray" onClick={onClose}>
            {t("trim.back")}
          </Button>
        </Stack>
      ) : (
        <PageLoader label={t("trim.loading")} />
      )}
    </TrimFrame>
  );
}

function TrimFrame({ onClose, children }: Readonly<{ onClose: () => void; children: React.ReactNode }>) {
  const { t } = useTranslation();
  useHotkeys([["Escape", onClose]]);
  return (
    <div className={classes.frame}>
      <div className={classes.frameBar}>
        <Tooltip label={t("editor.close")} position="bottom">
          <ActionIcon {...TOOLBAR_BUTTON} aria-label={t("editor.close")} onClick={onClose}>
            <IconArrowLeft size={TOOLBAR_ICON_SIZE} />
          </ActionIcon>
        </Tooltip>
      </div>
      <Center className={classes.frameBody}>{children}</Center>
    </div>
  );
}
