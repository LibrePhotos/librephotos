import { useEffect, useState } from "react";
import { useEnterOwnComputerMutation, useIsAuthenticatedQuery } from "../../api_client/auth";
import { forgetOpenKey, readOpenKey } from "../../util/storage";

export function useOpenKeyEntry(): boolean {
  const { data: isAuthenticated } = useIsAuthenticatedQuery();
  const { mutate: enter } = useEnterOwnComputerMutation();
  const [key] = useState(() => (isAuthenticated ? null : readOpenKey()));
  const [isEntering, setIsEntering] = useState(key !== null);

  useEffect(() => {
    if (key === null) return;
    forgetOpenKey();
    enter(key, { onSettled: () => setIsEntering(false) });
  }, [enter, key]);

  return isEntering;
}
