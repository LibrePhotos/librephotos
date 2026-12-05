import React, { lazy, Suspense, useState } from "react";
import { useDesktopAppQuery } from "../../api_client/server";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { usePromptTurn } from "../prompts/promptQueue";
import { useClosedPage } from "./useClosedPage";

const StartWithComputerModal = lazy(async () => ({
  default: (await import("./StartWithComputerModal")).StartWithComputerModal,
}));

export function DesktopAppExtras() {
  const { data: user } = useCurrentUserSelfDetailsQuery();
  const { data: app } = useDesktopAppQuery({ enabled: user?.is_superuser === true });
  const [answered, setAnswered] = useState(false);
  const asks = usePromptTurn("startWithComputer", app?.ask_to_start_with_computer === true && !answered);
  useClosedPage(app);
  if (!app || !asks) return null;
  return (
    <Suspense fallback={null}>
      <StartWithComputerModal app={app} onAnswered={() => setAnswered(true)} />
    </Suspense>
  );
}
