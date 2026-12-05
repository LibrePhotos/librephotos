import { useEffect, useState } from "react";
import { useEnterOwnComputerMutation, useIsAuthenticatedQuery } from "../../api_client/auth";
import { refusalOf, type OwnerCheckRefusal } from "../../api_client/ownerCheck";
import { forgetOpenKey, readOpenKey } from "../../util/storage";

type OpenKeyEntry = Readonly<{ isEntering: boolean; refusal: OwnerCheckRefusal | null }>;

export function useOpenKeyEntry(): OpenKeyEntry {
  const { data: isAuthenticated } = useIsAuthenticatedQuery();
  const { mutate: enter, error } = useEnterOwnComputerMutation();
  const [key] = useState(() => (isAuthenticated ? null : readOpenKey()));
  const [isEntering, setIsEntering] = useState(key !== null);

  useEffect(() => {
    if (key === null) return;
    forgetOpenKey();
    enter(key, { onSettled: () => setIsEntering(false) });
  }, [enter, key]);

  return { isEntering, refusal: refusalOf(error) };
}
