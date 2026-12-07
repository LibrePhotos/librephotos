import { useEffect, useRef } from "react";
import { useRouter } from "expo-router";
import { useSiteSettingsQuery, useUserSelfDetailsQuery } from "@librephotos/api-client";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { rewindToOpen, rewindWorthShowing } from "./rewindSeason";
import { rewindRoute, useRewindQuery } from "./RewindScreen";

export function RewindAutoOpen({ today = new Date() }: { today?: Date }) {
  const router = useRouter();
  const online = useOnlineStatus();
  const userId = useAuthStore((s) => s.userId);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  const settings = useSiteSettingsQuery();
  const year = online ? rewindToOpen(user.data, settings.data, today) : null;
  const rewind = useRewindQuery(year);
  const opened = useRef(false);
  const due = year !== null && rewindWorthShowing(rewind.data);

  useEffect(() => {
    if (!due || year === null || opened.current) return;
    opened.current = true;
    router.push(rewindRoute(year));
  }, [due, year, router]);

  return null;
}
