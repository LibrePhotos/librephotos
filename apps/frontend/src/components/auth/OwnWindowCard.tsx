import type { OwnWindowPage } from "@librephotos/api-client";
import { Button, Stack } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useOpenOwnWindowMutation } from "../../api_client/auth";
import { AuthCard } from "./AuthCard";
import { OwnWindowAnswer } from "./OwnWindowAnswer";

type Props = Readonly<{ page: OwnWindowPage }>;

export function OwnWindowCard({ page }: Props) {
  const { t } = useTranslation();
  const open = useOpenOwnWindowMutation();
  const isPhotos = page === "photos";
  return (
    <AuthCard
      title={isPhotos ? t("ownwindow.photos_title") : t("ownwindow.first_title")}
      description={isPhotos ? t("ownwindow.photos_text") : t("ownwindow.first_text")}
    >
      <Stack>
        <Button fullWidth loading={open.isPending} onClick={() => open.mutate(page)}>
          {isPhotos ? t("ownwindow.photos_open") : t("ownwindow.password_open")}
        </Button>
        <OwnWindowAnswer open={open} />
      </Stack>
    </AuthCard>
  );
}
