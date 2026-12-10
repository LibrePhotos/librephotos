import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { endpoints, serverKeys, useApiClient, useSiteSettingsQuery, useUserSelfDetailsQuery } from "@librephotos/api-client";
import { useSaveUser } from "@/features/profile/useSaveUser";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { promptMayShow, selectUnseen, WHATS_NEW_RELEASES, type WhatsNewDecision } from "./releases";
import { WhatsNewSheet } from "./WhatsNewSheet";

export function useRunningTag(enabled: boolean): string {
  const client = useApiClient();
  const tag = useQuery({ queryKey: serverKeys.imageTag(), queryFn: () => endpoints.fetchImageTag(client), enabled, staleTime: Infinity });
  return tag.data?.image_tag ?? "";
}

export function WhatsNewPrompt() {
  const isOnline = useOnlineStatus();
  const userId = useAuthStore((s) => s.userId);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  const settings = useSiteSettingsQuery();
  const runningTag = useRunningTag(isOnline);
  const save = useSaveUser();
  const marked = useRef<string | null>(null);
  const [closedTag, setClosedTag] = useState<string | null>(null);
  const enabled = settings.data?.whats_new_enabled;

  const decision = useMemo<WhatsNewDecision>(() => {
    const me = user.data;
    if (!me || !promptMayShow(me, runningTag, enabled)) return { kind: "nothing" };
    return selectUnseen(WHATS_NEW_RELEASES, {
      runningTag,
      lastSeenRelease: me.last_seen_release ?? "",
      dateJoined: me.date_joined,
      isAdmin: me.is_superuser === true,
    });
  }, [user.data, runningTag, enabled]);

  useEffect(() => {
    if (decision.kind !== "markSeen" || marked.current === decision.tag) return;
    marked.current = decision.tag;
    void save({ last_seen_release: decision.tag }).catch(() => undefined);
  }, [decision, save]);

  const shown = decision.kind === "show" && decision.tag !== closedTag ? decision : null;

  const close = () => {
    if (!shown) return;
    setClosedTag(shown.tag);
    void save({ last_seen_release: shown.tag }).catch(() => undefined);
  };

  return <WhatsNewSheet visible={shown !== null} releases={shown?.releases ?? []} onClose={close} />;
}
