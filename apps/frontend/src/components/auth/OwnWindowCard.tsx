import type { OwnWindowPage } from "@librephotos/api-client";
import { Button, Stack } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useOpenOwnWindowMutation } from "../../api_client/auth";
import type { OwnerCheckRefusal } from "../../api_client/ownerCheck";
import { useInstallation } from "../setup/useInstallation";
import { AuthCard } from "./AuthCard";
import { OwnerCheckStatus } from "./OwnerCheckStatus";
import { OwnWindowAnswer } from "./OwnWindowAnswer";

type Props = Readonly<{ page: OwnWindowPage; asks?: boolean; refusal?: OwnerCheckRefusal | null }>;

function usePhotosText(asks: boolean): string {
  const { t } = useTranslation();
  const isMac = useInstallation().kind === "macos";
  if (!asks) return t("ownwindow.photos_text");
  return isMac ? t("ownwindow.photos_asks_macos") : t("ownwindow.photos_asks_windows");
}

export function OwnWindowCard({ page, asks = false, refusal = null }: Props) {
  const { t } = useTranslation();
  const photosText = usePhotosText(asks);
  const open = useOpenOwnWindowMutation();
  const isPhotos = page === "photos";
  return (
    <AuthCard
      title={isPhotos ? t("ownwindow.photos_title") : t("ownwindow.first_title")}
      description={isPhotos ? photosText : t("ownwindow.first_text")}
    >
      <Stack>
        <Button fullWidth loading={open.isPending} onClick={() => open.mutate(page)}>
          {isPhotos ? t("ownwindow.photos_open") : t("ownwindow.password_open")}
        </Button>
        {open.isIdle ? (
          <OwnerCheckStatus ta="center" isAsking={false} refusal={refusal} namesCommand />
        ) : (
          <OwnWindowAnswer open={open} />
        )}
      </Stack>
    </AuthCard>
  );
}
