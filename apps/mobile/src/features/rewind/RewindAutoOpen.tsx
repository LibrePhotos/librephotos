import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "expo-router";
import { useSiteSettingsQuery, useUserSelfDetailsQuery } from "@librephotos/api-client";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { openRewind } from "./rewindOpen";
import { rewindToOpen, rewindWorthShowing } from "./rewindSeason";
import { useRewindQuery } from "./RewindScreen";

const PHOTOS_PATH = "/photos";

export function RewindAutoOpen({ enabled = true, today = new Date() }: { enabled?: boolean; today?: Date }) {
  const router = useRouter();
  const pathname = usePathname();
  const online = useOnlineStatus();
  const userId = useAuthStore((s) => s.userId);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  const settings = useSiteSettingsQuery();
  const year = online ? rewindToOpen(user.data, settings.data, today) : null;
  const rewind = useRewindQuery(year);
  const opened = useRef(false);
  const due = year !== null && rewindWorthShowing(rewind.data);
  const onTop = enabled && pathname === PHOTOS_PATH;

  useEffect(() => {
    if (!due || !onTop || year === null || opened.current) return;
    opened.current = openRewind(router, year);
  }, [due, onTop, year, router]);

  return null;
}
