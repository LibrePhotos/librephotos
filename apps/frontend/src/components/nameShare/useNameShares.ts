import type { NameShare } from "@librephotos/api-client";
import { useNameSharesQuery } from "../../api_client/nameShares/hooks";
import { useCurrentUserSelfDetailsQuery } from "../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";

export function useNameShares(enabled = true) {
  const query = useNameSharesQuery(enabled);
  const { data: self } = useCurrentUserSelfDetailsQuery();
  const shares: readonly NameShare[] = query.data ?? [];
  return {
    query,
    selfId: self?.id,
    given: shares.filter(share => share.owner.id === self?.id),
    received: shares.filter(share => share.recipient.id === self?.id),
  };
}
