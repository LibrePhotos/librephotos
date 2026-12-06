import { useEffect } from "react";
import { AppState } from "react-native";
import { useAuthStore } from "@/stores/auth";

export function useSessionBootstrap(): void {
  useEffect(() => {
    const restore = async (): Promise<void> => {
      const { status, bootstrap, onLoggedOutLocally } = useAuthStore.getState();
      if (status !== "unknown") return;
      try {
        await bootstrap();
      } catch {
        const unresolved = useAuthStore.getState().status === "unknown";
        if (unresolved && AppState.currentState === "active") onLoggedOutLocally("dataNotChecked");
      }
    };
    void restore();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void restore();
    });
    return () => sub.remove();
  }, []);
}
