type SettleCallbacks<Result> = Readonly<{
  onSuccess?: (result: Result) => void;
  onError?: () => void;
}>;

export function settleEach<Variables, Result>(
  mutateAsync: (variables: Variables) => Promise<Result>,
  variables: Variables,
  { onSuccess, onError }: SettleCallbacks<Result>
): void {
  void mutateAsync(variables).then(
    result => onSuccess?.(result),
    () => onError?.()
  );
}
