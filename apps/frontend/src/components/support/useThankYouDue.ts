import type { ProcessingStatus, SiteSettings, User } from "@librephotos/api-client";
import { useState } from "react";
import { useLibraryPreparationQuery } from "../../api_client/jobs/hooks/useLibraryPreparation";
import { useProcessingStatusUntil } from "../../api_client/jobs/hooks/useProcessingStatus";
import { libraryReady, thankYouPending } from "./supportPrompts";

export function useThankYouDue(
  user: Pick<User, "is_superuser" | "support_prompt_seen"> | undefined,
  settings: Pick<SiteSettings, "support_prompts_enabled"> | undefined
): ProcessingStatus | undefined {
  const pending = thankYouPending(user, settings);
  const { data: preparation } = useLibraryPreparationQuery({ watch: false });
  const isRead = preparation?.scan.state === "idle";
  const { data: status, isFetching } = useProcessingStatusUntil(pending && isRead, libraryReady);
  const [finished, setFinished] = useState<ProcessingStatus>();
  if (finished === undefined && pending && isRead && !isFetching && libraryReady(status)) setFinished(status);
  return pending ? finished : undefined;
}
