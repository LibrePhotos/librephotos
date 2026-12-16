import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { shareReach } from "./shareReach";

export function useShowsSharing(): boolean {
  const { data: user, isPending } = useCurrentUserSelfDetailsQuery();
  if (user) return user.shows_sharing !== false;
  return !isPending || shareReach(window.location.href) !== "computer";
}
