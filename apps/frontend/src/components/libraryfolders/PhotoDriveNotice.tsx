import type { PhotoDrive } from "@librephotos/api-client";
import React, { lazy, Suspense } from "react";
import { usePhotoDriveQuery } from "../../api_client/server";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { usePromptTurn } from "../prompts/promptQueue";

const PhotoDriveCard = lazy(async () => ({ default: (await import("./PhotoDriveCard")).PhotoDriveCard }));

const hasNews = (drive: PhotoDrive | undefined): drive is PhotoDrive =>
  !!drive && (drive.switched_to !== "" || drive.offers.length > 0);

export function PhotoDriveNotice() {
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const { data: drive } = usePhotoDriveQuery({ enabled: user?.is_superuser === true });
  const show = usePromptTurn("photoDriveCard", hasNews(drive));
  if (!show || !hasNews(drive)) return null;
  return (
    <Suspense fallback={null}>
      <PhotoDriveCard drive={drive} />
    </Suspense>
  );
}
