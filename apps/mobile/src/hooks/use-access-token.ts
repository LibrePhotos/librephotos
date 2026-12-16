import { useEffect, useState } from "react";
import { subscribeAccessToken, tokenStorage } from "@/lib/tokenStorage";

export function useAccessToken(): string | null {
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const read = () => {
      void Promise.resolve(tokenStorage.getAccessToken()).then((value: string | null) => {
        if (active) setToken(value);
      });
    };
    const unsubscribe = subscribeAccessToken(read);
    read();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return token;
}
