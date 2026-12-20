import { useBlocker } from "@tanstack/react-router";

export type LeaveGuard = Readonly<{ asking: boolean; stay: () => void; leave: () => void }>;

export function useLeaveGuard(autosave: Readonly<{ flush: () => Promise<boolean> }>): LeaveGuard {
  const blocker = useBlocker({
    shouldBlockFn: async () => !(await autosave.flush()),
    enableBeforeUnload: false,
    withResolver: true,
  });
  const asking = blocker.status === "blocked";
  return {
    asking,
    stay: () => blocker.reset?.(),
    leave: () => blocker.proceed?.(),
  };
}
