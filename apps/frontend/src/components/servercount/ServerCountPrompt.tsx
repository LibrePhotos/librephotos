import React, { lazy, Suspense } from "react";
import { useGetSettingsQuery } from "../../api_client/settings/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { usePromptTurn } from "../prompts/promptQueue";
import { mayAskAboutServerCount } from "./askAboutServerCount";

const ServerCountPromptModal = lazy(async () => ({
  default: (await import("./ServerCountPromptModal")).ServerCountPromptModal,
}));

export function ServerCountPrompt() {
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const { data: settings } = useGetSettingsQuery();
  const show = usePromptTurn("serverCount", mayAskAboutServerCount(user, settings));
  if (!show) return null;
  return (
    <Suspense fallback={null}>
      <ServerCountPromptModal />
    </Suspense>
  );
}
