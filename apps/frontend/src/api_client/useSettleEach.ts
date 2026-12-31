import { useCallback, useEffect, useRef } from "react";

type SettleCallbacks<Result> = Readonly<{
  onSuccess?: (result: Result) => void;
  onError?: (error: unknown) => void;
}>;

export type SettleEach = <Variables, Result>(
  mutateAsync: (variables: Variables) => Promise<Result>,
  variables: Variables,
  callbacks: SettleCallbacks<Result>
) => void;

export function useSettleEach(): SettleEach {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useCallback<SettleEach>((mutateAsync, variables, { onSuccess, onError }) => {
    void mutateAsync(variables).then(
      result => {
        if (mounted.current) onSuccess?.(result);
      },
      error => {
        if (mounted.current) onError?.(error);
      }
    );
  }, []);
}
